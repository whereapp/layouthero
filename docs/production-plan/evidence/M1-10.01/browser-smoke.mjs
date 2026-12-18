// Local genuine-Chromium product proof for V4 M1-10.01.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-10.01/browser-smoke.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1 with the real WASM renderer.
// No account, no external network, no paid services, no forced clicks, no custom short timeouts.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const screenshotsDir = path.join(here, "screenshots");
const reportPath = path.join(here, "report.json");
const projectTitle = "M1-10.01 Keyboard and Text Isolation";

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const local = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(local)) return local;
  const root = path.join(os.homedir(), ".npm/_npx");
  if (fs.existsSync(root)) {
    for (const entry of fs.readdirSync(root)) {
      const candidate = path.join(root, entry, "node_modules/playwright/index.js");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error("playwright package not found. Set PLAYWRIGHT_PATH.");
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

const TOOL_LABELS = [
  "Select (V)",
  "Frame (F)",
  "Prostokąt (R)",
  "Elipsa (O)",
  "Text (T)",
  "Hand (H)",
];

const report = {
  schema: "layouthero-m1-10.01-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran on the existing M1-10.01 implementation in the working tree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  wasmBytes: 0,
  viewport: { width: 1440, height: 900 },
  account: "none",
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "All clicks and keyboard input use real Playwright input without force; IME uses Chromium CDP Input.imeSetComposition/Input.insertText.",
  },
  steps: [],
  screenshots: [],
  serverMisses: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ok: true, ...detail });
}

async function run() {
  const distWasm = path.join(distDir, "lh_adapter.wasm");
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  assert.ok(fs.existsSync(distWasm), `missing ${distWasm}`);
  report.wasmBytes = fs.statSync(distWasm).size;
  fs.mkdirSync(screenshotsDir, { recursive: true });

  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  report.chromiumPath = executablePath;
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  let browser;
  let context;
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    report.chromium = browser.version();
    context = await browser.newContext({ viewport: report.viewport });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => report.network.pageErrors.push(String(err)));
    page.on("response", (res) => {
      if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
    });
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(server.url) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        report.network.externalRequests.push(`${req.method()} ${url}`);
      }
    });

    const canvas = page.getByRole("application", { name: "Design canvas" });
    const tree = page.getByRole("tree", { name: "Layers" });
    const toolbar = page.locator(".lh-design-toolbar");
    const inspector = page.locator('aside[aria-label="Inspector"]');
    const undoButton = toolbar.getByRole("button", { name: "Cofnij", exact: true });
    const paletteDialog = page.getByRole("dialog", { name: "Polecenia" });
    const paletteSearch = page.getByRole("searchbox", { name: "Szukaj polecenia" });

    async function shot(file) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      const target = path.join(screenshotsDir, file);
      await page.screenshot({ path: target, fullPage: false });
      const rel = `screenshots/${file}`;
      report.screenshots.push(rel);
      return rel;
    }

    async function revision() {
      const text = await page.getByText(/^Revision \d+$/).first().textContent();
      return Number(String(text).replace("Revision ", ""));
    }

    async function waitRevisionAbove(previous) {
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
      return revision();
    }

    async function waitStatusMatching(source) {
      await page.waitForFunction(
        (pattern) => {
          const text = document.querySelector(".lh-canvas-status")?.textContent?.trim() ?? "";
          return new RegExp(pattern).test(text);
        },
        source,
        { timeout: 10000 },
      );
    }

    async function toolPressed(label) {
      return await toolbar.getByRole("button", { name: label, exact: true }).getAttribute("aria-pressed");
    }

    async function expectToolState(activeLabel) {
      for (const label of TOOL_LABELS) {
        assert.equal(
          await toolPressed(label),
          label === activeLabel ? "true" : "false",
          `${label} pressed state when active tool is ${activeLabel}`,
        );
      }
    }

    async function waitToolPressed(label) {
      await page.waitForFunction(
        (expected) => {
          const button = [...document.querySelectorAll(".lh-design-toolbar button")].find(
            (el) => el.textContent?.trim() === expected,
          );
          return button?.getAttribute("aria-pressed") === "true";
        },
        label,
        { timeout: 5000 },
      );
    }

    async function rows() {
      return await tree
        .getByRole("treeitem")
        .evaluateAll((els) =>
          els.map((el) => ({
            id: el.getAttribute("data-node-id"),
            label: el.getAttribute("aria-label"),
          })),
        );
    }

    async function activeInfo() {
      return await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return { tag: null, role: null, label: null, text: null };
        return {
          tag: el.tagName,
          role: el.getAttribute("role"),
          label: el.getAttribute("aria-label"),
          text: (el.textContent ?? "").trim().slice(0, 80),
        };
      });
    }

    async function canvasFocused() {
      return await page.evaluate(() => {
        const el = document.activeElement;
        return Boolean(el && el.getAttribute("role") === "application");
      });
    }

    async function waitCanvasFocused() {
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("role") === "application",
        undefined,
        { timeout: 5000 },
      );
      assert.equal(await canvasFocused(), true, "canvas did not receive focus");
    }

    async function camera() {
      const raw = await canvas.getAttribute("data-camera");
      const [x, y, zoom] = String(raw).split(",").map(Number);
      assert.ok([x, y, zoom].every(Number.isFinite), `invalid camera ${raw}`);
      return { x, y, zoom, raw };
    }

    async function selectRow(nameRe) {
      const row = tree.getByRole("treeitem", { name: nameRe });
      const id = await row.getAttribute("data-node-id");
      assert.ok(id, `missing data-node-id for ${nameRe}`);
      await row.click();
      await page.waitForFunction(
        (expected) =>
          document
            .querySelector('aside[aria-label="Inspector"] [data-selection-id]')
            ?.getAttribute("data-selection-id") === expected,
        id,
      );
      await page.waitForTimeout(100);
      return id;
    }

    // Ordinary product route: /projects -> /projects/new -> /p/:id/plan -> /p/:id/design/:pageId.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    report.routeObserved.push(new URL(page.url()).pathname);
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    report.routeObserved.push(new URL(page.url()).pathname);
    await page.getByLabel("Nazwa projektu").fill(projectTitle);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const planPath = new URL(page.url()).pathname;
    assert.match(planPath, /^\/p\/[^/]+\/plan$/);
    report.routeObserved.push(planPath);
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await canvas.waitFor();
    await page.locator(".lh-page-tab--active").click();
    await page.waitForFunction(() => !location.pathname.endsWith("/overview"));
    const designPath = new URL(page.url()).pathname;
    assert.match(designPath, /^\/p\/[^/]+\/design\/[^/]+$/);
    report.routeObserved.push(designPath);
    await page.getByText("No layers on this page.").waitFor({ timeout: 10000 });
    await page.waitForFunction(() => {
      const value = document.querySelector('[role="application"]')?.getAttribute("data-view-size") ?? "";
      return value.length > 0 && !value.startsWith("0x0");
    });
    assert.equal(await undoButton.isDisabled(), true, "fresh project Undo must start disabled");
    assert.equal(await revision(), 1);

    // A. Plain T on the focused canvas selects Text; Enter creates the text layer used below.
    await canvas.focus();
    await page.keyboard.press("t");
    await waitToolPressed("Text (T)");
    await expectToolState("Text (T)");
    const textToolAfterCanvasT = await toolPressed("Text (T)");
    await page.keyboard.press("Enter");
    await waitStatusMatching("^Created text at revision 2\\.$");
    const textRow = tree.getByRole("treeitem", { name: /Tekst 1, text/ });
    await textRow.waitFor({ timeout: 10000 });
    const textRowId = await textRow.getAttribute("data-node-id");
    await waitRevisionAbove(1);
    assert.equal(await revision(), 2);
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    recordStep("canvas-t-selects-text-tool-and-enter-creates-one-text-layer", {
      route: designPath,
      revisionBefore: 1,
      revisionAfter: await revision(),
      textNodeId: textRowId,
      textToolPressedAfterT: textToolAfterCanvasT,
      rows: await rows(),
    });

    // Fit the created text into view for readable screenshots, then return focus to the canvas.
    const canvasToolbar = page.locator(".lh-canvas-toolbar");
    const fitPageButton = canvasToolbar.getByRole("button", { name: "Fit page", exact: true });
    await fitPageButton.click();
    await page.waitForTimeout(120);
    await canvas.focus();
    await page.keyboard.press("v");
    await waitToolPressed("Select (V)");
    await expectToolState("Select (V)");

    // B. Command search + keyboard execution of an available command restores canvas focus.
    const cameraBeforeZoom = await camera();
    const revisionBeforeZoom = await revision();
    await page.keyboard.press("Control+k");
    await paletteSearch.waitFor();
    assert.equal((await activeInfo()).role, "searchbox", "palette search must autofocus");
    await paletteSearch.fill("powiększ");
    const zoomOption = page.getByRole("option", { name: /Powiększ/ });
    await zoomOption.waitFor();
    assert.equal(await zoomOption.getAttribute("aria-disabled"), null);
    assert.equal(await zoomOption.getAttribute("aria-selected"), "true");
    const searchAvailableShot = await shot("01-palette-available-command.png");
    await page.keyboard.press("Enter");
    await paletteDialog.waitFor({ state: "detached", timeout: 5000 });
    await page.waitForFunction(
      (raw) => document.querySelector('[role="application"]')?.getAttribute("data-camera") !== raw,
      cameraBeforeZoom.raw,
    );
    const cameraAfterZoom = await camera();
    assert.ok(
      Math.abs(cameraAfterZoom.zoom - cameraBeforeZoom.zoom * 1.25) < 0.01,
      `zoom command should scale camera by 1.25: ${cameraBeforeZoom.raw} -> ${cameraAfterZoom.raw}`,
    );
    await waitCanvasFocused();
    await expectToolState("Select (V)");
    assert.equal(await revision(), revisionBeforeZoom, "zoom command must not change revision");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    recordStep("palette-searches-and-executes-available-command-by-keyboard", {
      query: "powiększ",
      optionLabel: "Powiększ",
      executedWith: "Enter",
      cameraBefore: cameraBeforeZoom,
      cameraAfter: cameraAfterZoom,
      revisionBefore: revisionBeforeZoom,
      revisionAfter: await revision(),
      focusAfterClose: await activeInfo(),
      toolAfterClose: "Select (V)",
      screenshot: searchAvailableShot,
    });

    // C. Escape closes the palette and restores the opener button focus.
    const commandsButton = toolbar.getByRole("button", { name: "Polecenia", exact: true });
    await commandsButton.click();
    await paletteSearch.waitFor();
    assert.equal((await activeInfo()).role, "searchbox");
    await page.keyboard.press("Escape");
    await paletteDialog.waitFor({ state: "detached", timeout: 5000 });
    await page.waitForFunction(
      () => {
        const el = document.activeElement;
        return el?.tagName === "BUTTON" && (el.textContent ?? "").trim() === "Polecenia";
      },
      undefined,
      { timeout: 5000 },
    );
    await expectToolState("Select (V)");
    recordStep("palette-escape-restores-focus-to-opener-button", {
      opener: "Polecenia button",
      focusAfterClose: await activeInfo(),
      toolAfterClose: "Select (V)",
    });

    // D. Palette IME isolation, unavailable command behavior, and canvas focus handoff to T.
    const revisionBeforeDisabled = await revision();
    const rowsBeforeDisabled = await rows();
    await canvas.focus();
    await page.keyboard.press("Control+k");
    await paletteSearch.waitFor();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await page.waitForTimeout(100);
    const paletteImeDuring = await paletteSearch.inputValue();
    assert.equal(paletteImeDuring, "にほん", "IME composition must stay in palette search");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(100);
    assert.equal(await paletteDialog.isVisible(), true, "Mod+K during IME composition must not toggle palette");
    assert.equal(await paletteSearch.inputValue(), "にほん", "shortcut during IME must not alter composition");
    await cdp.send("Input.insertText", { text: "日本" });
    await page.waitForTimeout(120);
    const paletteImeAfter = await paletteSearch.inputValue();
    assert.equal(paletteImeAfter, "日本", "committed IME text must stay in palette search");
    await expectToolState("Select (V)");
    assert.equal(await revision(), revisionBeforeDisabled, "palette IME input changed revision");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal((await activeInfo()).role, "searchbox");

    await paletteSearch.fill("pióro");
    const penOption = page.getByRole("option", { name: /Pióro/ });
    await penOption.waitFor();
    assert.equal(await penOption.getAttribute("aria-disabled"), "true");
    assert.equal(await penOption.getAttribute("aria-selected"), "true");
    const unavailableReason = page.getByText("Pióro jest poza zakresem tego etapu.");
    await unavailableReason.waitFor();
    const disabledShot = await shot("02-palette-unavailable-command.png");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    assert.equal(await paletteDialog.isVisible(), true, "Enter on unavailable command must keep palette open");
    assert.equal((await activeInfo()).role, "searchbox", "focus must remain in palette search");
    assert.equal(await revision(), revisionBeforeDisabled, "unavailable command changed revision");
    assert.deepEqual(await rows(), rowsBeforeDisabled, "unavailable command changed layer rows");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);

    await page.keyboard.press("Escape");
    await paletteDialog.waitFor({ state: "detached", timeout: 5000 });
    await waitCanvasFocused();
    await page.keyboard.press("t");
    await waitToolPressed("Text (T)");
    await expectToolState("Text (T)");
    const canvasFocusThenTShot = await shot("03-palette-escape-canvas-t-selects-text.png");
    recordStep("palette-unavailable-command-is-inert-and-escape-returns-canvas-focus-to-t", {
      ime: {
        duringComposition: paletteImeDuring,
        afterCommit: paletteImeAfter,
        modKDuringCompositionKeptDialogOpen: true,
      },
      disabledCommand: {
        query: "pióro",
        ariaDisabled: "true",
        reason: "Pióro jest poza zakresem tego etapu.",
        enterKeptPaletteOpen: true,
        revisionBefore: revisionBeforeDisabled,
        revisionAfter: await revision(),
        rowsUnchanged: true,
        toolAfterEnter: "Select (V)",
      },
      escapeFocus: await activeInfo(),
      afterEscapeTSelectedTool: "Text (T)",
      screenshot: disabledShot,
      focusThenTSheet: canvasFocusThenTShot,
    });
    await fitPageButton.click();
    await page.waitForTimeout(120);
    await canvas.focus();
    await page.keyboard.press("v");
    await waitToolPressed("Select (V)");
    await expectToolState("Select (V)");

    // E. Inline text: T and IME stay local, Escape restores canvas focus, then T selects Text.
    await selectRow(/Tekst 1, text/);
    await canvas.focus();
    await page.keyboard.press("Enter");
    const inline = page.getByLabel(/Edytuj tekst: Tekst 1/);
    await inline.waitFor({ timeout: 5000 });
    assert.equal(await inline.evaluate((el) => el.tagName), "TEXTAREA");
    assert.equal(
      await inline.evaluate((el) => el === document.activeElement),
      true,
      "inline editor must receive focus",
    );
    const inspectorText = inspector.getByLabel("Treść tekstu", { exact: true });
    const inlineRevisionBefore = await revision();
    const inlineRowsBefore = await rows();
    assert.equal(await inspectorText.inputValue(), "", "committed inspector value should start empty");

    await page.keyboard.type("t");
    assert.equal(await inline.inputValue(), "t", "T must type into inline text");
    await expectToolState("Select (V)");
    assert.equal(await paletteDialog.count(), 0, "T in inline text opened the palette");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal(await revision(), inlineRevisionBefore);
    assert.equal(await inspectorText.inputValue(), "", "inline draft must not commit to inspector");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(100);
    assert.equal(await paletteDialog.count(), 0, "Mod+K in inline text opened the palette");
    assert.equal(await inline.inputValue(), "t");
    await expectToolState("Select (V)");

    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await page.waitForTimeout(100);
    const inlineImeDuring = await inline.inputValue();
    assert.equal(inlineImeDuring, "tにほん", "IME composition must stay in inline text");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(100);
    assert.equal(await paletteDialog.count(), 0, "Mod+K during inline IME opened the palette");
    assert.equal(await inline.inputValue(), "tにほん", "shortcut during inline IME altered draft");
    await expectToolState("Select (V)");
    await cdp.send("Input.insertText", { text: "日本" });
    await page.waitForTimeout(120);
    const inlineImeAfter = await inline.inputValue();
    assert.equal(inlineImeAfter, "t日本", "committed IME text must stay in inline text");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal(await revision(), inlineRevisionBefore, "inline text input changed revision");
    assert.equal((await rows()).length, inlineRowsBefore.length);
    assert.equal(await inspectorText.inputValue(), "", "inline draft must still not commit");
    const inlineShot = await shot("04-inline-t-ime-isolation.png");
    recordStep("inline-t-and-ime-stay-local-without-palette-or-tool-leakage", {
      revisionBefore: inlineRevisionBefore,
      revisionAfter: await revision(),
      rowsBefore: inlineRowsBefore.length,
      rowsAfter: (await rows()).length,
      valueAfterT: "t",
      valueAfterModK: "t",
      duringIme: inlineImeDuring,
      afterModKDuringIme: inlineImeDuring,
      afterIme: inlineImeAfter,
      committedInspectorValue: await inspectorText.inputValue(),
      toolAfterInputs: "Select (V)",
      draftElements: 0,
      paletteElements: 0,
      screenshot: inlineShot,
    });

    await inline.press("Escape");
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });
    await waitCanvasFocused();
    await expectToolState("Select (V)");
    assert.equal(await revision(), inlineRevisionBefore, "inline Escape changed revision");
    assert.equal((await rows()).length, inlineRowsBefore.length);
    assert.equal(await inspectorText.inputValue(), "", "inline Escape must discard local draft");
    assert.equal(await paletteDialog.count(), 0);
    await page.keyboard.press("t");
    await waitToolPressed("Text (T)");
    await expectToolState("Text (T)");
    const inlineFocusThenTShot = await shot("05-inline-escape-canvas-t-selects-text.png");
    recordStep("inline-escape-restores-canvas-focus-then-t-selects-text", {
      focusAfterEscape: await activeInfo(),
      toolBeforeT: "Select (V)",
      toolAfterT: "Text (T)",
      revision: await revision(),
      committedInspectorValue: await inspectorText.inputValue(),
      screenshot: inlineFocusThenTShot,
    });
    await canvas.focus();
    await page.keyboard.press("v");
    await waitToolPressed("Select (V)");
    await expectToolState("Select (V)");

    // F. Inspector text field: T and IME stay local; Escape cancels the draft without changing tools.
    await inspectorText.focus();
    assert.equal(
      await inspectorText.evaluate((el) => el === document.activeElement),
      true,
      "inspector text field must receive focus",
    );
    const inspectorRevisionBefore = await revision();
    const inspectorRowsBefore = await rows();
    assert.equal(await inspectorText.inputValue(), "");
    await page.keyboard.type("t");
    assert.equal(await inspectorText.inputValue(), "t", "T must type into inspector text");
    await expectToolState("Select (V)");
    assert.equal(await paletteDialog.count(), 0);
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal(await revision(), inspectorRevisionBefore);
    assert.equal((await rows()).length, inspectorRowsBefore.length);
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(100);
    assert.equal(await paletteDialog.count(), 0, "Mod+K in inspector text opened the palette");
    assert.equal(await inspectorText.inputValue(), "t");
    await expectToolState("Select (V)");

    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await page.waitForTimeout(100);
    const inspectorImeDuring = await inspectorText.inputValue();
    assert.equal(inspectorImeDuring, "tにほん", "IME composition must stay in inspector text");
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(100);
    assert.equal(await paletteDialog.count(), 0, "Mod+K during inspector IME opened the palette");
    assert.equal(await inspectorText.inputValue(), "tにほん");
    await expectToolState("Select (V)");
    await cdp.send("Input.insertText", { text: "日本" });
    await page.waitForTimeout(120);
    const inspectorImeAfter = await inspectorText.inputValue();
    assert.equal(inspectorImeAfter, "t日本", "committed IME text must stay in inspector text");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal(await revision(), inspectorRevisionBefore, "inspector draft changed revision");
    assert.equal((await rows()).length, inspectorRowsBefore.length);
    const inspectorShot = await shot("06-inspector-t-ime-isolation.png");
    recordStep("inspector-t-and-ime-stay-local-without-palette-or-tool-leakage", {
      revisionBefore: inspectorRevisionBefore,
      revisionAfter: await revision(),
      rowsBefore: inspectorRowsBefore.length,
      rowsAfter: (await rows()).length,
      valueAfterT: "t",
      valueAfterModK: "t",
      duringIme: inspectorImeDuring,
      afterModKDuringIme: inspectorImeDuring,
      afterIme: inspectorImeAfter,
      toolAfterInputs: "Select (V)",
      draftElements: 0,
      paletteElements: 0,
      screenshot: inspectorShot,
    });

    await inspectorText.press("Escape");
    await page.waitForTimeout(100);
    assert.equal(await inspectorText.inputValue(), "", "inspector Escape must revert the local draft");
    await expectToolState("Select (V)");
    assert.equal(await paletteDialog.count(), 0);
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0);
    assert.equal(await revision(), inspectorRevisionBefore, "inspector Escape changed revision");
    assert.equal((await rows()).length, inspectorRowsBefore.length);
    recordStep("inspector-escape-reverts-local-draft-without-tool-or-revision-change", {
      valueAfterEscape: await inspectorText.inputValue(),
      focusAfterEscape: await activeInfo(),
      toolAfterEscape: "Select (V)",
      revision: await revision(),
      note: "Inspector Escape reverts the field draft and keeps focus in the field; canvas focus restoration applies to the inline editor and palette, verified above.",
    });

    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = report.network.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = report.network.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(report.network.externalRequests, []);
    assert.deepEqual(report.network.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);
    report.serverMisses = server.misses;
    report.ok = true;
    report.finishedAt = new Date().toISOString();
  } catch (error) {
    report.error = error instanceof Error ? `${error.stack ?? error.message}` : String(error);
    throw error;
  } finally {
    await browser?.close();
    await server.close();
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

await run();
