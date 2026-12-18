// Local follow-up browser proof for the M1-05 shell layout regression found in M1-12 phase 3.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-12/phase3-followup/walkthrough.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1, fresh temporary persistent Chromium profile.
// No account, no external network, no paid services, no forced clicks, no custom short timeouts.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const screenshotsDir = path.join(here, "screenshots");
const reportPath = path.join(here, "report.json");

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  const root = path.join(os.homedir(), ".npm/_npx");
  if (fs.existsSync(root)) {
    for (const entry of fs.readdirSync(root)) {
      const candidate = path.join(root, entry, "node_modules/playwright/index.js");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error("playwright package not found. Set PLAYWRIGHT_PATH or run pnpm install.");
}

function findChrome() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
  const root = path.join(os.homedir(), ".cache/ms-playwright");
  if (!fs.existsSync(root)) throw new Error(`no Playwright browser cache at ${root}`);
  const dirs = fs
    .readdirSync(root)
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(a.slice("chromium-".length)) - Number(b.slice("chromium-".length)));
  const latest = dirs.at(-1);
  if (!latest) throw new Error(`no Playwright Chromium under ${root}`);
  const exe = path.join(root, latest, "chrome-linux64/chrome");
  if (!fs.existsSync(exe)) throw new Error(`missing Chromium executable ${exe}`);
  return exe;
}

function startAppServer() {
  const mime = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".html": "text/html; charset=utf-8",
    ".wasm": "application/wasm",
    ".json": "application/json; charset=utf-8",
  };
  const misses = [];
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const isStaticAsset = pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm";
    const filePath = isStaticAsset
      ? path.resolve(distDir, "." + pathname)
      : path.resolve(distDir, "index.html");
    if (filePath !== distDir && !filePath.startsWith(`${distDir}${path.sep}`)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      misses.push(pathname);
      res.writeHead(404).end("not found");
      return;
    }
    res.setHeader("Content-Type", mime[path.extname(filePath)] ?? "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("failed to bind static app server"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        misses,
        close: () =>
          new Promise((done, fail) => {
            server.close((err) => (err ? fail(err) : done()));
          }),
      });
    });
  });
}

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

async function waitSaved(page) {
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor({ timeout: 15000 });
}

async function waitRevisionAbove(page, previous) {
  await page.waitForFunction(
    (prev) => {
      const node = [...document.querySelectorAll("p, span, div")].find((el) =>
        /^Revision \d+$/.test((el.textContent ?? "").trim()),
      );
      return node && Number((node.textContent ?? "").trim().replace("Revision ", "")) > prev;
    },
    previous,
    { timeout: 10000 },
  );
  return revision(page);
}

async function stageLink(page, name) {
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name, exact: true })
    .click();
}

const report = {
  schema: "layouthero-m1-12-phase3-followup-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Walkthrough ran with the layout fix applied in the working tree on top of the recorded commit, before the local commit.",
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/overview",
  chromium: null,
  profile: { mode: "fresh temporary persistent Chromium user-data-dir", removedAfterRun: false },
  account: "none",
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "All pointer clicks use Playwright default actionability and default timeout. Narrow check uses a real touchscreen tap.",
  },
  pointerBlockedControls: [],
  checks: [],
  serverMisses: [],
  error: null,
};

const checkSpecs = [
  ["desktop-1440-click", "1440 desktop: layout bounds and real pointer click on Wstaw instancję"],
  ["desktop-1440-keyboard", "1440 desktop: keyboard focus + Enter on Wstaw instancję"],
  ["narrow-390-touch", "390 narrow drawer: layout bounds and real touch tap on Wstaw instancję"],
  ["narrow-390-focus", "390 narrow drawer: insertion visible in Layers and focus restored after Escape"],
];
const results = new Map();
function setResult(id, data) {
  if (!checkSpecs.some(([key]) => key === id)) throw new Error(`unknown check id ${id}`);
  results.set(id, { id, ...data });
}

function screenshotRel(file) {
  return `phase3-followup/screenshots/${file}`;
}

async function shot(page, file) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotsDir, file), fullPage: false });
  return screenshotRel(file);
}

async function measure(locatorRoot, button) {
  return locatorRoot.evaluate(
    (root, target) => {
      const r = (el) => {
        const b = el.getBoundingClientRect();
        return {
          x: Number(b.x.toFixed(2)),
          y: Number(b.y.toFixed(2)),
          width: Number(b.width.toFixed(2)),
          height: Number(b.height.toFixed(2)),
          right: Number(b.right.toFixed(2)),
          bottom: Number(b.bottom.toFixed(2)),
        };
      };
      const buttonEl = [...root.querySelectorAll("button")].find(
        (item) => item.textContent?.trim() === target,
      );
      if (!buttonEl) return { error: "insert button not found in root" };
      const buttonRect = r(buttonEl);
      const rootRect = r(root);
      const cx = buttonRect.x + buttonRect.width / 2;
      const cy = buttonRect.y + buttonRect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const canvasEl = document.querySelector('[aria-label="Design canvas"]');
      const style = getComputedStyle(document.documentElement);
      return {
        root: rootRect,
        button: buttonRect,
        canvas: canvasEl ? r(canvasEl) : null,
        rootScrollWidth: root.scrollWidth,
        rootClientWidth: root.clientWidth,
        horizontalOverflow: root.scrollWidth > root.clientWidth,
        buttonHorizontallyInsideRoot:
          buttonRect.x >= rootRect.x && buttonRect.right <= rootRect.right,
        buttonCenterHit: {
          tag: hit?.tagName ?? null,
          className: typeof hit?.className === "string" ? hit.className : null,
          isButton: hit === buttonEl || Boolean(hit && buttonEl.contains(hit)),
        },
        tokens: {
          layers: style.getPropertyValue("--desktop-layers").trim(),
          inspector: style.getPropertyValue("--desktop-inspector").trim(),
        },
      };
    },
    button,
  );
}

async function run() {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  fs.mkdirSync(screenshotsDir, { recursive: true });

  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-phase3-followup-profile-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless: true,
      viewport: { width: 1440, height: 900 },
      hasTouch: true,
    });
    report.chromium = context.browser()?.version() ?? "chromium";
    const page = context.pages()[0] ?? (await context.newPage());

    page.on("pageerror", (err) => report.network.pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
    });
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(server.url) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        report.network.externalRequests.push(`${req.method()} ${url}`);
      }
    });

    // Ordinary product route: Projects -> New project -> Plan -> Design.
    await page.goto(`${server.url}/`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    await page.getByLabel("Nazwa projektu").fill("Phase 3 Layout Follow-up");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const projectId = new URL(page.url()).pathname.split("/")[2];
    assert.ok(projectId, "project id missing from /p/:id/plan");
    await stageLink(page, "Design");
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    const designPath = new URL(page.url()).pathname;
    assert.equal(designPath, `/p/${projectId}/design/overview`);

    // Create Frame 1 through normal toolbar + canvas keyboard activation.
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await waitSaved(page);
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).click();

    // Create component (with a variant axis, matching the phase-3 state) in Library > Components.
    const left = page.locator('aside.lh-design-panel[aria-label="Layers"]');
    await left.getByRole("tab", { name: "Library", exact: true }).click();
    await left.getByRole("tab", { name: "Components", exact: true }).click();
    await left.getByLabel("Nazwa komponentu", { exact: true }).fill("Karta komponentu");
    await left.getByLabel("Grupa", { exact: true }).fill("Karty");
    await left.getByRole("button", { name: "Utwórz komponent", exact: true }).click();
    await left.getByText("Utworzono komponent 'Karta komponentu'.", { exact: true }).waitFor();
    await left.getByLabel("Nowa oś", { exact: true }).fill("size");
    await left.getByLabel("Wartości (po przecinku)", { exact: true }).fill("sm, lg");
    await left.getByLabel("Domyślna", { exact: true }).fill("sm");
    await left.getByRole("button", { name: "Dodaj oś wariantów", exact: true }).click();
    await left.getByText("Dodano oś wariantów 'size'.", { exact: true }).waitFor();
    await waitSaved(page);

    // 1) Desktop 1440: geometry, pointer click, insertion.
    const desktopInsert = left.getByRole("button", { name: "Wstaw instancję", exact: true }).first();
    await desktopInsert.scrollIntoViewIfNeeded();
    await desktopInsert.waitFor();
    const desktopBefore = await measure(left, "Wstaw instancję");
    assert.equal(desktopBefore.error, undefined, desktopBefore.error);
    assert.equal(desktopBefore.horizontalOverflow, false, "desktop left panel has horizontal overflow");
    assert.equal(desktopBefore.buttonHorizontallyInsideRoot, true, "insert button is clipped by panel");
    assert.equal(desktopBefore.buttonCenterHit.isButton, true, "canvas intercepts pointer at button center");
    assert.ok(
      !desktopBefore.canvas || desktopBefore.button.right <= desktopBefore.canvas.x,
      "insert button overlaps the canvas column",
    );
    const desktopScreenshotBefore = await shot(page, "01-desktop-1440-before-click.png");

    const desktopRevBefore = await revision(page);
    const desktopClickStart = Date.now();
    await desktopInsert.click();
    const desktopClickElapsedMs = Date.now() - desktopClickStart;
    await left
      .getByText("Wstawiono instancję komponentu 'Karta komponentu'.", { exact: true })
      .waitFor();
    const desktopRevAfterClick = await waitRevisionAbove(page, desktopRevBefore);
    await waitSaved(page);
    const desktopScreenshotAfter = await shot(page, "02-desktop-1440-after-click.png");

    await left.getByRole("tab", { name: "Layers", exact: true }).click();
    const desktopInstanceRow = page
      .getByRole("treeitem", { name: /Karta komponentu Instance, instance/i })
      .first();
    await desktopInstanceRow.waitFor();
    const desktopInstanceLabel = await desktopInstanceRow.getAttribute("aria-label");
    const desktopScreenshotLayers = await shot(page, "03-desktop-1440-layers-instance.png");

    setResult("desktop-1440-click", {
      name: "1440 desktop: layout bounds and real pointer click on Wstaw instancję",
      status: "passed",
      actual: {
        viewport: { width: 1440, height: 900 },
        layout: desktopBefore,
        action: "locator.click() default actionability, no force, no custom timeout",
        clickElapsedMs: desktopClickElapsedMs,
        statusMessage: "Wstawiono instancję komponentu 'Karta komponentu'.",
        revisionBefore: desktopRevBefore,
        revisionAfter: desktopRevAfterClick,
        insertedLayer: desktopInstanceLabel,
      },
      evidence: [desktopScreenshotBefore, desktopScreenshotAfter, desktopScreenshotLayers],
      placeholders: [],
    });

    // 2) Desktop 1440: keyboard focus + Enter still inserts an instance.
    await left.getByRole("tab", { name: "Library", exact: true }).click();
    await left.getByRole("tab", { name: "Components", exact: true }).click();
    const keyboardInsert = left.getByRole("button", { name: "Wstaw instancję", exact: true }).first();
    await keyboardInsert.waitFor();
    const keyboardRevBefore = await revision(page);
    await keyboardInsert.focus();
    const keyboardFocused = await keyboardInsert.evaluate((el) => el === document.activeElement);
    assert.equal(keyboardFocused, true, "insert button did not receive keyboard focus");
    await page.keyboard.press("Enter");
    await left
      .getByText("Wstawiono instancję komponentu 'Karta komponentu'.", { exact: true })
      .waitFor();
    const keyboardRevAfter = await waitRevisionAbove(page, keyboardRevBefore);
    await waitSaved(page);
    await left.getByRole("tab", { name: "Layers", exact: true }).click();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('[role="treeitem"]')].filter((el) =>
          /Karta komponentu Instance, instance/i.test(el.getAttribute("aria-label") ?? ""),
        ).length >= 2,
    );
    const desktopInstanceCount = await page
      .getByRole("treeitem", { name: /Karta komponentu Instance, instance/i })
      .count();
    setResult("desktop-1440-keyboard", {
      name: "1440 desktop: keyboard focus + Enter on Wstaw instancję",
      status: "passed",
      actual: {
        mechanism: "focus + Enter",
        focusedBeforeEnter: keyboardFocused,
        revisionBefore: keyboardRevBefore,
        revisionAfter: keyboardRevAfter,
        instanceRowsAfter: desktopInstanceCount,
      },
      evidence: [],
      placeholders: [],
    });

    // 3) Narrow 390: existing <=1024px drawer behavior; real touch tap inserts an instance.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => {
      const panel = document.querySelector('aside.lh-design-panel[aria-label="Layers"]');
      return panel instanceof HTMLElement && getComputedStyle(panel).display === "none";
    });
    const libraryTrigger = page.getByRole("button", { name: "Library", exact: true });
    await libraryTrigger.waitFor();
    assert.equal(await libraryTrigger.isVisible(), true, "Library drawer trigger not visible at 390");
    await libraryTrigger.click();
    const libraryDrawer = page.getByRole("dialog", { name: "Library", exact: true });
    await libraryDrawer.waitFor();
    await libraryDrawer.getByRole("tab", { name: "Components", exact: true }).click();
    const narrowInsert = libraryDrawer
      .getByRole("button", { name: "Wstaw instancję", exact: true })
      .first();
    await narrowInsert.scrollIntoViewIfNeeded();
    await narrowInsert.waitFor();
    const drawerContent = libraryDrawer.locator(".lh-drawer-content");
    const narrowBefore = await measure(drawerContent, "Wstaw instancję");
    assert.equal(narrowBefore.error, undefined, narrowBefore.error);
    assert.equal(narrowBefore.horizontalOverflow, false, "narrow drawer content has horizontal overflow");
    assert.equal(narrowBefore.buttonHorizontallyInsideRoot, true, "insert button clipped in drawer");
    assert.equal(narrowBefore.buttonCenterHit.isButton, true, "drawer button center is not the button");
    const narrowScreenshotBefore = await shot(page, "04-narrow-390-before-tap.png");

    const narrowRevBefore = await revision(page);
    const box = await narrowInsert.boundingBox();
    assert.ok(box, "missing insert button bounding box");
    const tapStart = Date.now();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    const tapElapsedMs = Date.now() - tapStart;
    await libraryDrawer
      .getByText("Wstawiono instancję komponentu 'Karta komponentu'.", { exact: true })
      .waitFor();
    const narrowRevAfter = await waitRevisionAbove(page, narrowRevBefore);
    await waitSaved(page);
    const narrowScreenshotAfter = await shot(page, "05-narrow-390-after-tap.png");

    setResult("narrow-390-touch", {
      name: "390 narrow drawer: layout bounds and real touch tap on Wstaw instancję",
      status: "passed",
      actual: {
        viewport: { width: 390, height: 844 },
        drawer: narrowBefore,
        action: "page.touchscreen.tap() at button center",
        tapElapsedMs,
        statusMessage: "Wstawiono instancję komponentu 'Karta komponentu'.",
        revisionBefore: narrowRevBefore,
        revisionAfter: narrowRevAfter,
      },
      evidence: [narrowScreenshotBefore, narrowScreenshotAfter],
      placeholders: [],
    });

    // 4) Narrow 390: Escape closes the drawer, focus returns to trigger, Layers drawer shows the instance.
    await page.keyboard.press("Escape");
    await libraryDrawer.waitFor({ state: "detached" });
    const focusAfterEscape = await page.evaluate(() => ({
      tag: document.activeElement?.tagName ?? null,
      text: (document.activeElement?.textContent ?? "").trim(),
      isLibraryTrigger:
        document.activeElement instanceof HTMLElement &&
        document.activeElement.textContent?.trim() === "Library",
    }));
    assert.equal(focusAfterEscape.isLibraryTrigger, true, "focus did not return to Library trigger");

    const layersTrigger = page.getByRole("button", { name: "Layers", exact: true });
    await layersTrigger.click();
    const layersDrawer = page.getByRole("dialog", { name: "Layers", exact: true });
    await layersDrawer.waitFor();
    await layersDrawer
      .getByRole("treeitem", { name: /Karta komponentu Instance, instance/i })
      .first()
      .waitFor();
    const narrowInstanceRows = await layersDrawer
      .getByRole("treeitem", { name: /Karta komponentu Instance, instance/i })
      .count();
    const narrowInstanceLabels = await layersDrawer
      .getByRole("treeitem")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
    const narrowScreenshotLayers = await shot(page, "06-narrow-390-layers-instance.png");
    await page.keyboard.press("Escape");
    await layersDrawer.waitFor({ state: "detached" });
    const focusAfterLayersEscape = await page.evaluate(() => ({
      text: (document.activeElement?.textContent ?? "").trim(),
      isLayersTrigger:
        document.activeElement instanceof HTMLElement &&
        document.activeElement.textContent?.trim() === "Layers",
    }));
    assert.equal(focusAfterLayersEscape.isLayersTrigger, true, "focus did not return to Layers trigger");

    setResult("narrow-390-focus", {
      name: "390 narrow drawer: insertion visible in Layers and focus restored after Escape",
      status: "passed",
      actual: {
        focusAfterLibraryEscape: focusAfterEscape,
        instanceRowsInLayersDrawer: narrowInstanceRows,
        layersDrawerRows: narrowInstanceLabels,
        focusAfterLayersEscape,
      },
      evidence: [narrowScreenshotLayers],
      placeholders: [],
    });

    assert.equal(report.network.externalRequests.length, 0, "unexpected external request");
    assert.equal(report.network.consoleErrors.length, 0, "unexpected console error");
    assert.equal(report.network.pageErrors.length, 0, "unexpected page error");
    assert.equal(report.network.failedUrls.length, 0, "unexpected failed URL");
    assert.equal(server.misses.length, 0, "static server missed a route/asset");
    report.ok = true;
  } catch (error) {
    report.error = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
  } finally {
    if (context) await context.close();
    await server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    report.profile.removedAfterRun = !fs.existsSync(userDataDir);
    report.serverMisses = server.misses;
    report.checks = checkSpecs.map(
      ([id, name]) =>
        results.get(id) ?? { id, name, status: "not-run", actual: null, evidence: [], placeholders: [] },
    );
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  if (!report.ok) {
    throw new Error(report.error ?? "walkthrough failed");
  }
}

await run();
console.log("phase3-followup walkthrough passed");
