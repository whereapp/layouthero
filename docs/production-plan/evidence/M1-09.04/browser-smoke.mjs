// Local genuine-Chromium product proof for V4 M1-09.04.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-09.04/browser-smoke.mjs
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
const projectTitle = "M1-09.04 Create Tools";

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

function parseBounds(raw) {
  const [x, y, width, height] = String(raw).split(",").map(Number);
  assert.ok([x, y, width, height].every(Number.isFinite), `invalid bounds ${raw}`);
  return { raw, x, y, width, height };
}

const report = {
  schema: "layouthero-m1-09.04-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran on the existing M1-09.04 implementation in the working tree on top of the recorded commit, before the local scoped evidence commit.",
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
    note: "All clicks, pointer drags, keyboard input and IME use real Playwright/CDP input without force; IME uses Chromium CDP Input.imeSetComposition/Input.insertText.",
  },
  steps: [],
  screenshots: [],
  serverMisses: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ok: true, ...detail });
}

const TOOLS = [
  {
    kind: "frame",
    label: "Frame (F)",
    shortcut: "f",
    row: /Frame 1, frame/,
    status: /Created frame at revision \d+\./,
    slot: { x0: 20, y0: 20, x1: 116, y1: 92 },
  },
  {
    kind: "rect",
    label: "Prostokąt (R)",
    shortcut: "r",
    row: /Prostokąt 1, rect/,
    status: /Created rectangle at revision \d+\./,
    slot: { x0: 136, y0: 20, x1: 216, y1: 76 },
  },
  {
    kind: "ellipse",
    label: "Elipsa (O)",
    shortcut: "o",
    row: /Elipsa 1, ellipse/,
    status: /Created ellipse at revision \d+\./,
    slot: { x0: 236, y0: 20, x1: 300, y1: 84 },
  },
  {
    kind: "text",
    label: "Text (T)",
    shortcut: "t",
    row: /Tekst 1, text/,
    status: /Created text at revision \d+\./,
    slot: { x0: 20, y0: 116, x1: 140, y1: 156 },
  },
];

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
    const status = page.locator(".lh-canvas-status");
    const undoButton = toolbar.getByRole("button", { name: "Cofnij", exact: true });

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
      for (const tool of TOOLS) {
        assert.equal(
          await toolPressed(tool.label),
          tool.label === activeLabel ? "true" : "false",
          `${tool.label} pressed state when active tool is ${activeLabel}`,
        );
      }
      if (activeLabel === "Select (V)") {
        assert.equal(await toolPressed("Select (V)"), "true");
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

    async function canvasFocused() {
      return await page.evaluate(() => {
        const el = document.activeElement;
        return Boolean(el && el.getAttribute("role") === "application");
      });
    }

    async function camera() {
      const raw = await canvas.getAttribute("data-camera");
      const [x, y, zoom] = String(raw).split(",").map(Number);
      assert.ok([x, y, zoom].every(Number.isFinite), `invalid camera ${raw}`);
      return { x, y, zoom, raw };
    }

    async function clientOfWorld(wx, wy) {
      const cam = await camera();
      const box = await canvas.boundingBox();
      assert.ok(box, "canvas bounding box missing");
      return { x: box.x + (wx - cam.x) * cam.zoom, y: box.y + (wy - cam.y) * cam.zoom };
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

    async function selectionBounds() {
      const raw = await canvas
        .locator("[data-selection-id]")
        .first()
        .getAttribute("data-selection-bounds");
      return parseBounds(raw);
    }

    async function canvasBox() {
      const box = await canvas.boundingBox();
      assert.ok(box, "canvas bounding box missing");
      assert.ok(box.width > 560 && box.height > 140, `canvas too small for proof: ${box.width}x${box.height}`);
      return box;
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
    const page1Id = designPath.split("/").at(-1);
    assert.ok(page1Id && page1Id !== "overview", `unexpected design page path ${designPath}`);
    report.routeObserved.push(designPath);
    await page.getByText("No layers on this page.").waitFor({ timeout: 10000 });
    await page.waitForFunction(() => {
      const value = document.querySelector('[role="application"]')?.getAttribute("data-view-size") ?? "";
      return value.length > 0 && !value.startsWith("0x0");
    });
    assert.equal(await undoButton.isDisabled(), true, "fresh project Undo must start disabled");
    const box = await canvasBox();
    async function point(tool, which) {
      const world =
        which === "start"
          ? { x: tool.slot.x0, y: tool.slot.y0 }
          : { x: tool.slot.x1, y: tool.slot.y1 };
      const screen = await clientOfWorld(world.x, world.y);
      assert.ok(
        screen.x > box.x + 2 &&
          screen.x < box.x + box.width - 2 &&
          screen.y > box.y + 2 &&
          screen.y < box.y + box.height - 2,
        `${tool.kind} pointer point outside canvas: ${JSON.stringify(screen)} in ${JSON.stringify(box)}`,
      );
      return screen;
    }
    const canvasToolbar = page.locator(".lh-canvas-toolbar");
    const fitPageButton = canvasToolbar.getByRole("button", { name: "Fit page", exact: true });
    await fitPageButton.click();
    await canvas.focus();

    // A. Toolbar activation + Esc during stationary and dragged pointer drafts before pointer-up.
    const initialRevision = await revision();
    const cancels = [];
    for (const tool of TOOLS) {
      await toolbar.getByRole("button", { name: tool.label, exact: true }).click();
      await waitToolPressed(tool.label);
      await expectToolState(tool.label);

      // Stationary pointer draft (would become the default text node on plain pointer-up).
      const start = await point(tool, "start");
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.keyboard.press("Escape");
      await waitStatusMatching("^Preview cancelled\\.$");
      assert.equal(await toolPressed(tool.label), "true", `${tool.kind} tool must stay active after draft cancel`);
      await page.mouse.up();
      await page.waitForTimeout(100);
      assert.equal(await revision(), initialRevision, `${tool.kind} stationary cancel changed revision`);
      assert.equal((await rows()).length, 0, `${tool.kind} stationary cancel left a tree row`);
      assert.equal(await undoButton.isDisabled(), true, `${tool.kind} stationary cancel left undo`);

      // Dragged pointer draft, Esc before pointer-up.
      const end = await point(tool, "end");
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 5 });
      await page.locator(".lh-canvas-draft").waitFor({ state: "visible" });
      assert.equal(await canvasFocused(), true, "canvas must own the draft focus for Escape");
      let draftShot = null;
      if (tool.kind === "frame") draftShot = await shot("01-frame-draft-before-escape.png");
      await page.keyboard.press("Escape");
      await page.locator(".lh-canvas-draft").waitFor({ state: "detached" });
      await waitStatusMatching("^Preview cancelled\\.$");
      assert.equal(await toolPressed(tool.label), "true", `${tool.kind} tool must stay active after drag cancel`);
      await page.mouse.up();
      await page.waitForTimeout(150);
      assert.equal(await revision(), initialRevision, `${tool.kind} drag cancel changed revision`);
      assert.equal((await rows()).length, 0, `${tool.kind} drag cancel left a tree row`);
      assert.equal(await undoButton.isDisabled(), true, `${tool.kind} drag cancel left undo`);
      cancels.push({
        kind: tool.kind,
        activation: `toolbar ${tool.label}`,
        stationary: { status: "Preview cancelled.", revision: initialRevision, rows: 0, undoDisabled: true },
        dragged: { status: "Preview cancelled.", revision: initialRevision, rows: 0, undoDisabled: true },
        draftVisibleBeforeEscape: true,
        screenshot: draftShot,
      });
    }
    const cancelShot = await shot("02-pointer-cancel-clean.png");
    recordStep("toolbar-tools-cancel-drafts-without-node-revision-or-undo", {
      revisionBefore: initialRevision,
      revisionAfter: await revision(),
      rows: await rows(),
      undoDisabled: await undoButton.isDisabled(),
      cancels,
      screenshot: cancelShot,
    });

    // B. Keyboard shortcut activation + successful drag commits once for all four types.
    await toolbar.getByRole("button", { name: "Select (V)", exact: true }).click();
    await waitToolPressed("Select (V)");
    await canvas.click({ position: { x: 20, y: 20 } });
    assert.equal(await canvasFocused(), true, "real canvas click must focus canvas");
    const shortcutCommits = [];
    for (const tool of TOOLS) {
      const before = await revision();
      await page.keyboard.press(tool.shortcut);
      await waitToolPressed(tool.label);
      await expectToolState(tool.label);
      const start = await point(tool, "start");
      const end = await point(tool, "end");
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 5 });
      await page.locator(".lh-canvas-draft").waitFor({ state: "visible" });
      await page.mouse.up();
      await waitStatusMatching(`${tool.status.source}`);
      const after = await waitRevisionAbove(before);
      assert.equal(after, before + 1, `${tool.kind} commit must advance revision by exactly one`);
      await tree.getByRole("treeitem", { name: tool.row }).waitFor({ timeout: 10000 });
      const geometry = await selectionBounds();
      assert.ok(geometry.x >= 0 && geometry.y >= 0, `${tool.kind} must commit inside the page surface`);
      const afterRows = await rows();
      assert.equal(afterRows.length, shortcutCommits.length + 1, `${tool.kind} commit created extra rows`);
      assert.equal(await undoButton.isEnabled(), true, `${tool.kind} commit must enable Undo`);
      await page.waitForTimeout(150);
      assert.equal(await revision(), after, `${tool.kind} committed more than once`);
      assert.equal((await rows()).length, afterRows.length, `${tool.kind} row count changed after commit`);
      shortcutCommits.push({
        kind: tool.kind,
        activation: `keyboard shortcut ${tool.shortcut}`,
        revisionBefore: before,
        revisionAfter: after,
        rows: afterRows.length,
        row: afterRows.find((entry) => tool.row.test(entry.label ?? "")),
        bounds: geometry,
      });
    }
    const page1Rows = await rows();
    const page1Revision = await revision();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const allToolsShot = await shot("03-all-tools-committed.png");
    recordStep("shortcuts-create-four-types-with-single-commit", {
      revisionAfter: page1Revision,
      rowCount: page1Rows.length,
      rows: page1Rows,
      commits: shortcutCommits,
      screenshot: allToolsShot,
    });

    // C. Active page routing: Nowa strona creates Page 2 and routes there; all four tools target only Page 2.
    await page.getByRole("button", { name: "Nowa strona", exact: true }).click();
    await page.waitForFunction((oldPath) => location.pathname !== oldPath, designPath);
    const page2Path = new URL(page.url()).pathname;
    const page2Id = page2Path.split("/").at(-1);
    assert.ok(page2Id && page2Id !== page1Id, `unexpected Page 2 path ${page2Path}`);
    report.routeObserved.push(page2Path);
    await page.waitForFunction(
      () => document.querySelector(".lh-page-tab--active")?.textContent?.trim() === "Page 2",
    );
    await page.getByText("No layers on this page.").waitFor({ timeout: 10000 });
    await page.waitForFunction(() => {
      const value = document.querySelector('[role="application"]')?.getAttribute("data-view-size") ?? "";
      return value.length > 0 && !value.startsWith("0x0");
    });
    assert.equal(await undoButton.isEnabled(), true, "new page creation should keep history enabled");
    await fitPageButton.click();
    await canvas.focus();

    const page2Commits = [];
    const page2Activators = [
      { tool: TOOLS[0], mode: "toolbar" },
      { tool: TOOLS[1], mode: "shortcut" },
      { tool: TOOLS[2], mode: "toolbar" },
      { tool: TOOLS[3], mode: "shortcut" },
    ];
    for (const { tool, mode } of page2Activators) {
      const before = await revision();
      if (mode === "toolbar") {
        await toolbar.getByRole("button", { name: tool.label, exact: true }).click();
        await waitToolPressed(tool.label);
      } else {
        assert.equal(await canvasFocused(), true, `canvas must remain focused before shortcut ${tool.shortcut}`);
        await page.keyboard.press(tool.shortcut);
        await waitToolPressed(tool.label);
      }
      const start = await point(tool, "start");
      const end = await point(tool, "end");
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 5 });
      await page.locator(".lh-canvas-draft").waitFor({ state: "visible" });
      await page.mouse.up();
      await waitStatusMatching(`${tool.status.source}`);
      const after = await waitRevisionAbove(before);
      assert.equal(after, before + 1, `Page 2 ${tool.kind} commit must advance revision by one`);
      await tree.getByRole("treeitem", { name: tool.row }).waitFor({ timeout: 10000 });
      const geometry = await selectionBounds();
      assert.ok(geometry.x >= 0 && geometry.y >= 0, `Page 2 ${tool.kind} must commit inside the page`);
      await page.waitForTimeout(120);
      assert.equal(await revision(), after, `Page 2 ${tool.kind} committed more than once`);
      page2Commits.push({
        kind: tool.kind,
        activation: mode === "toolbar" ? `toolbar ${tool.label}` : `keyboard shortcut ${tool.shortcut}`,
        revisionBefore: before,
        revisionAfter: after,
        pageId: page2Id,
        bounds: geometry,
      });
    }
    const page2Rows = await rows();
    assert.equal(page2Rows.length, 4, "Page 2 must contain exactly four nodes");
    assert.equal(new Set(page2Rows.map((entry) => entry.id)).size, 4, "Page 2 ids must be unique");
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    for (const row of page2Rows) {
      assert.ok(
        !page1Rows.some((p1) => p1.id === row.id),
        `Page 2 row ${row.id} collides with Page 1`,
      );
    }
    const page2Revision = await revision();
    const page2Shot = await shot("04-page2-routed.png");
    recordStep("page2-activation-and-isolated-node-ids", {
      page1Id,
      page2Id,
      page2Revision,
      commits: page2Commits,
      page1Ids: page1Rows.map((entry) => entry.id),
      page2Ids: page2Rows.map((entry) => entry.id),
      page2Rows,
      screenshot: page2Shot,
    });

    // Switch back to Page 1: only Page 1's rows remain there; switching to Page 2 returns its rows.
    const revisionBeforeSwitch = await revision();
    await page.getByRole("button", { name: "Strona Page 1", exact: true }).click();
    await page.waitForFunction((expectedPath) => location.pathname === expectedPath, designPath);
    await page.waitForFunction(
      (expectedIds) => {
        const current = [...document.querySelectorAll('[role="tree"] [role="treeitem"]')].map((el) =>
          el.getAttribute("data-node-id"),
        );
        return (
          current.length === expectedIds.length &&
          expectedIds.every((id, index) => current[index] === id)
        );
      },
      page1Rows.map((entry) => entry.id),
    );
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const switchedBackRows = await rows();
    assert.deepEqual(switchedBackRows, page1Rows, "Page 1 rows changed after Page 2 creation");
    assert.equal(await revision(), revisionBeforeSwitch, "switching pages must not change revision");
    const page1Shot = await shot("05-page1-preserved.png");

    await page.getByRole("button", { name: "Strona Page 2", exact: true }).click();
    await page.waitForFunction((expectedPath) => location.pathname === expectedPath, page2Path);
    await page.waitForFunction(
      (expectedIds) => {
        const current = [...document.querySelectorAll('[role="tree"] [role="treeitem"]')].map((el) =>
          el.getAttribute("data-node-id"),
        );
        return (
          current.length === expectedIds.length &&
          expectedIds.every((id, index) => current[index] === id)
        );
      },
      page2Rows.map((entry) => entry.id),
    );
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    assert.deepEqual(await rows(), page2Rows, "Page 2 rows changed after switching back");
    recordStep("page-switching-preserves-routing-without-revision-change", {
      page1Path: designPath,
      page2Path,
      revisionBeforeSwitch,
      revisionAfterSwitch: await revision(),
      page1Rows: page1Rows.map((entry) => entry.label),
      page2Rows: page2Rows.map((entry) => entry.label),
      page1Screenshot: page1Shot,
    });

    // D. Inline text + IME and ordinary text input shortcut isolation.
    assert.equal(await toolPressed("Select (V)"), "true", "remounted page should start with Select active");
    await selectRow(/Tekst 1, text/);
    const bounds = await selectionBounds();
    const center = await clientOfWorld(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.dblclick(center.x, center.y);
    const textarea = page.getByLabel(/Edytuj tekst: Tekst 1/);
    await textarea.waitFor({ timeout: 10000 });
    assert.equal(await textarea.evaluate((el) => el.tagName), "TEXTAREA");
    assert.equal(await textarea.evaluate((el) => el === document.activeElement), true);
    assert.equal(await textarea.inputValue(), "");

    const inlineRevisionBefore = await revision();
    const rowsBeforeInline = await rows();
    await page.keyboard.type("frotvh");
    assert.equal(await textarea.inputValue(), "frotvh", "shortcut letters must reach inline text");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0, "typing opened a canvas draft");
    assert.equal(await revision(), inlineRevisionBefore, "typing in inline text changed revision");
    assert.equal((await rows()).length, rowsBeforeInline.length, "typing in inline text changed node count");

    await page.keyboard.press("Control+z");
    await page.waitForTimeout(120);
    const afterInlineUndoShortcut = await textarea.inputValue();
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0, "Ctrl+Z opened a canvas draft");
    assert.equal(await revision(), inlineRevisionBefore, "Ctrl+Z in inline text changed revision");
    assert.equal((await rows()).length, rowsBeforeInline.length, "Ctrl+Z in inline text changed node count");

    await textarea.press("Control+a");
    await page.keyboard.type("frotvh");
    assert.equal(await textarea.inputValue(), "frotvh");
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await page.waitForTimeout(100);
    const duringIme = await textarea.inputValue();
    await cdp.send("Input.insertText", { text: "日本" });
    await page.waitForTimeout(120);
    const afterIme = await textarea.inputValue();
    assert.equal(duringIme, "frotvhにほん", "IME composition was not kept local to inline text");
    assert.equal(afterIme, "frotvh日本", "IME result was not kept local to inline text");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0, "IME opened a canvas draft");
    assert.equal(await revision(), inlineRevisionBefore, "IME composition changed revision");
    assert.equal((await rows()).length, rowsBeforeInline.length, "IME composition changed node count");
    const inlineShot = await shot("06-inline-text-ime-isolation.png");

    await textarea.press("Escape");
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });
    assert.equal(await canvasFocused(), true, "Escape should return focus to canvas");
    await expectToolState("Select (V)");
    assert.equal(await revision(), inlineRevisionBefore, "cancelling inline draft changed revision");
    assert.equal((await rows()).length, rowsBeforeInline.length, "cancelling inline draft changed nodes");
    recordStep("inline-text-typing-mod-z-and-ime-are-isolated", {
      revisionBefore: inlineRevisionBefore,
      revisionAfter: await revision(),
      rowsBefore: rowsBeforeInline.length,
      rowsAfter: (await rows()).length,
      valueAfterTyping: "frotvh",
      valueAfterModZ: afterInlineUndoShortcut,
      duringIme,
      afterIme,
      toolAfterInputs: "Select (V)",
      draftElements: 0,
      canceledCleanly: true,
      screenshot: inlineShot,
    });

    const filter = page.getByLabel("Filtruj warstwy");
    const filterRevisionBefore = await revision();
    const filterRowsBefore = await rows();
    await filter.click();
    await page.keyboard.type("frotvh");
    assert.equal(await filter.inputValue(), "frotvh");
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0, "filter typing opened a canvas draft");
    assert.equal(await revision(), filterRevisionBefore, "filter typing changed revision");
    assert.ok(
      (await page.locator(".lh-layer-filter-count").textContent())?.includes(`z ${filterRowsBefore.length} warstw`),
      "filter typing changed total layer count",
    );
    const filterShot = await shot("07-input-isolation.png");
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(100);
    const afterFilterUndoShortcut = await filter.inputValue();
    await expectToolState("Select (V)");
    assert.equal(await page.locator(".lh-canvas-draft").count(), 0, "filter Ctrl+Z opened a canvas draft");
    assert.equal(await revision(), filterRevisionBefore, "filter Ctrl+Z changed revision");

    await filter.press("Control+a");
    await page.keyboard.press("Backspace");
    await page.waitForFunction(
      (expected) =>
        document.querySelectorAll('[role="tree"] [role="treeitem"]').length === expected,
      filterRowsBefore.length,
    );
    assert.equal(await filter.inputValue(), "");
    assert.equal(await revision(), filterRevisionBefore, "clearing filter changed revision");
    assert.deepEqual(await rows(), filterRowsBefore, "clearing filter changed layer rows");
    recordStep("ordinary-text-input-ignores-shortcuts-and-mod-z", {
      revisionBefore: filterRevisionBefore,
      revisionAfter: await revision(),
      totalLayers: filterRowsBefore.length,
      filterValueDuringTyping: "frotvh",
      filterValueAfterModZ: afterFilterUndoShortcut,
      restoredFilterValue: "",
      toolAfterInputs: "Select (V)",
      screenshot: filterShot,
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
