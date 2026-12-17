import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const lhCliPath = path.join(repoDir, "target/release/lh-cli");
const lhAdapterPath = path.join(repoDir, "target/release/lh-adapter");
const distWasmPath = path.join(distDir, "lh_adapter.wasm");

const reportPath = path.join(here, "walkthrough-report.json");
const recoveryPath = path.join(here, "recovery-export.json");
const cliPngPath = path.join(here, "cli-render.png");
const wasmPngPath = path.join(here, "wasm-render.png");
const nativeShapesPngPath = path.join(here, "native-shapes.png");
const wasmShapesPngPath = path.join(here, "wasm-shapes.png");
const screenshotPath = path.join(here, "walkthrough-design.png");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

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

async function renderViaWasm(wasmBytes, docJsonText, width, height, profile) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const imports = {
    __wbindgen_placeholder__: {
      __wbindgen_describe: () => 0,
    },
    __wbindgen_externref_xform__: {
      __wbindgen_externref_statics_end: () => {},
      __wbindgen_externref_table_set_null: () => {},
      __wbindgen_externref_table_grow: () => 0,
    },
  };
  const { instance } = await WebAssembly.instantiate(wasmBytes, imports);
  const exp = instance.exports;
  const payloadObj = { document: JSON.parse(docJsonText), width, height };
  if (profile === "shapes") payloadObj.profile = "shapes";
  const inBytes = encoder.encode(JSON.stringify(payloadObj));
  const inPtr = exp.lh_alloc(inBytes.length) >>> 0;
  new Uint8Array(exp.memory.buffer, inPtr, inBytes.length).set(inBytes);
  const scratch = exp.lh_alloc(8) >>> 0;
  let outPtr = 0;
  let outLen = 0;
  try {
    const code = exp.lh_open(inPtr, inBytes.length, scratch, scratch + 4);
    const view = new DataView(exp.memory.buffer);
    outPtr = view.getUint32(scratch, true);
    outLen = view.getUint32(scratch + 4, true);
    const outJson = decoder.decode(new Uint8Array(exp.memory.buffer, outPtr, outLen).slice());
    const parsed = JSON.parse(outJson);
    assert.equal(code, 0, parsed.error ?? "lh_open failed");
    assert.equal(parsed.ok, true, parsed.error ?? "WASM projection returned ok=false");
    return {
      revision: parsed.revision,
      layoutContentHash: parsed.layoutContentHash,
      nodes: parsed.nodes,
      diagnostics: parsed.diagnostics,
      png: Buffer.from(parsed.pngBase64, "base64"),
      rgba: Buffer.from(parsed.rgbaBase64, "base64"),
    };
  } finally {
    exp.lh_dealloc(inPtr, inBytes.length);
    if (outPtr !== 0 && outLen !== 0) exp.lh_dealloc(outPtr, outLen);
    exp.lh_dealloc(scratch, 8);
    exp.lh_dispose();
  }
}

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

async function waitSaved(page) {
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor({ timeout: 15000 });
}

async function tabUntil(page, predicate, maxTabs = 50) {
  for (let i = 0; i < maxTabs; i += 1) {
    if (await page.evaluate(predicate)) {
      return i;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`target element not reached within ${maxTabs} Tab presses`);
}

async function readCanvasInkStats(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".lh-canvas-bitmap");
    if (!(canvas instanceof HTMLCanvasElement)) return { width: 0, height: 0, nonZeroAlpha: 0 };
    const ctx = canvas.getContext("2d");
    if (!ctx || canvas.width === 0 || canvas.height === 0) {
      return { width: canvas.width, height: canvas.height, nonZeroAlpha: 0 };
    }
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonZeroAlpha = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) nonZeroAlpha += 1;
    }
    return { width: canvas.width, height: canvas.height, nonZeroAlpha };
  });
}

const report = {
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  chromium: null,
  wasmBytes: 0,
  account: "none",
  mockDataUsed: false,
  steps: [],
  timingsMs: {},
  keyboardAudit: {},
  renderParity: {},
  consoleErrors: [],
  pageErrors: [],
  failedUrls: [],
  serverMisses: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

async function run() {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), "missing apps/web/dist/index.html");
  assert.ok(fs.existsSync(distWasmPath), "missing apps/web/dist/lh_adapter.wasm");
  assert.ok(fs.existsSync(lhCliPath), "missing target/release/lh-cli");
  assert.ok(fs.existsSync(lhAdapterPath), "missing target/release/lh-adapter");
  report.wasmBytes = fs.statSync(distWasmPath).size;

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-c1-06-profile-"));
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-c1-06-cli-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless: true,
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    report.chromium = context.browser()?.version() ?? "chromium";
    const page = context.pages()[0] ?? (await context.newPage());

    page.on("pageerror", (err) => report.pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") report.consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) report.failedUrls.push(`${res.status()} ${res.url()}`);
    });

    const tStart = performance.now();

    // 1. Landing "/" -> redirects to "/projects" with empty state (no mock/sample projects)
    await page.goto(`${server.url}/`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/projects");
    const initialProjectCount = await page.getByRole("link", { name: "Otwórz projekt" }).count();
    assert.equal(initialProjectCount, 0, "fresh profile must have 0 projects (no mock data)");
    recordStep("landing-empty-no-account", { ok: true, pathname: "/projects", initialProjectCount });

    // 2. Keyboard navigation to create blank project (skip AI)
    const tabsToCreate = await tabUntil(
      page,
      () =>
        document.activeElement instanceof HTMLAnchorElement &&
        document.activeElement.textContent?.trim() === "Utwórz projekt",
    );
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    await page.getByText(/Nie wymaga konta ani AI/i).waitFor();

    const tabsToName = await tabUntil(
      page,
      () => document.activeElement instanceof HTMLInputElement && document.activeElement.id === "project-name",
    );
    const tCreateStart = performance.now();
    await page.keyboard.type("C1-06 Gate Project");
    const tabsToSubmit = await tabUntil(
      page,
      () =>
        document.activeElement instanceof HTMLButtonElement &&
        document.activeElement.textContent?.trim() === "Utwórz projekt",
    );
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const createProjectMs = Math.round(performance.now() - tCreateStart);
    const planUrl = new URL(page.url()).pathname;
    const projectIdMatch = /^\/p\/([^/]+)\/plan$/.exec(planUrl);
    assert.ok(projectIdMatch, `unexpected plan path: ${planUrl}`);
    const projectId = decodeURIComponent(projectIdMatch[1]);
    report.timingsMs.createProjectMs = createProjectMs;
    recordStep("create-blank-project-keyboard", {
      ok: true,
      projectId,
      planUrl,
      tabsToCreate,
      tabsToName,
      tabsToSubmit,
      createProjectMs,
    });

    // 3. Navigate to Design route and verify WASM readiness
    const tDesignStart = performance.now();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    const coldDesignReadyMs = Math.round(performance.now() - tDesignStart);
    report.timingsMs.coldDesignReadyMs = coldDesignReadyMs;
    const designPathname = new URL(page.url()).pathname;
    assert.match(designPathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    const overflowOnDesign = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.equal(overflowOnDesign, 0, "expected 0 horizontal overflow on Design");
    recordStep("open-design-route", {
      ok: true,
      pathname: designPathname,
      coldDesignReadyMs,
      horizontalOverflowPx: overflowOnDesign,
    });

    const pointFor = async (worldX, worldY) =>
      page.evaluate(
        ({ worldX, worldY }) => {
          const view = document.querySelector('[aria-label="Design canvas"]');
          if (!(view instanceof HTMLElement)) throw new Error("missing design canvas");
          const rect = view.getBoundingClientRect();
          const [x, y, zoom] = (view.dataset.camera ?? "").split(",").map(Number);
          return {
            x: rect.left + (worldX - x) * zoom,
            y: rect.top + (worldY - y) * zoom,
          };
        },
        { worldX, worldY },
      );

    // 4. Create Frame (keyboard), Rect (pointer), Ellipse (pointer), Text (keyboard)
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    assert.equal(await revision(page), 2);
    recordStep("create-frame", { ok: true, revision: 2 });

    await page.getByRole("button", { name: "Prostokąt (R)", exact: true }).click();
    const r0 = await pointFor(20, 140);
    const r1 = await pointFor(160, 220);
    await page.mouse.move(r0.x, r0.y);
    await page.mouse.down();
    await page.mouse.move(r1.x, r1.y);
    await page.mouse.up();
    await page.getByRole("treeitem", { name: /Prostokąt 1, rect/i }).waitFor();
    assert.equal(await revision(page), 3);
    recordStep("create-rect", { ok: true, revision: 3 });

    await page.getByRole("button", { name: "Elipsa (O)", exact: true }).click();
    const e0 = await pointFor(190, 140);
    const e1 = await pointFor(310, 240);
    await page.mouse.move(e0.x, e0.y);
    await page.mouse.down();
    await page.mouse.move(e1.x, e1.y);
    await page.mouse.up();
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    assert.equal(await revision(page), 4);
    recordStep("create-ellipse", { ok: true, revision: 4 });

    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 5);
    recordStep("create-text", { ok: true, revision: 5 });

    // 5. Edit in Inspector: Rect width + Text name, Polish characters, font size
    await page.getByRole("treeitem", { name: /Prostokąt 1, rect/i }).click();
    await page.getByText("Selected Prostokąt 1 (rect).").waitFor({ timeout: 5000 });
    const widthInput = page.getByLabel("Szerokość", { exact: true });
    await widthInput.fill("175");
    await waitSaved(page);
    const revAfterRectEdit = await revision(page);
    assert.ok(revAfterRectEdit > 5);

    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).click();
    await page.getByText("Selected Tekst 1 (text).").waitFor({ timeout: 5000 });
    const nameInput = page.getByLabel("Nazwa", { exact: true });
    assert.equal(await nameInput.inputValue(), "Tekst 1");
    await nameInput.fill("Nagłówek Polski");
    await nameInput.press("Enter");
    await page.getByRole("treeitem", { name: /Nagłówek Polski, text/i }).waitFor({ timeout: 5000 });
    const textInput = page.getByLabel("Treść tekstu", { exact: true });
    await textInput.fill("Zażółć gęślą jaźń");
    await textInput.press("Enter");
    await page.getByLabel("Rozmiar tekstu", { exact: true }).fill("28");
    await waitSaved(page);
    const revAfterInspectorEdits = await revision(page);
    const inkStats = await readCanvasInkStats(page);
    assert.ok(inkStats.nonZeroAlpha > 0, "expected painted pixels on canvas bitmap");
    recordStep("edit-in-inspector", {
      ok: true,
      rectWidth: "175",
      textName: "Nagłówek Polski",
      textCharacters: "Zażółć gęślą jaźń",
      textSize: "28",
      revision: revAfterInspectorEdits,
      canvasInkPixels: inkStats.nonZeroAlpha,
    });

    // 6. Undo and Redo in active session
    await canvas.focus();
    await page.keyboard.press("Control+Z");
    await page.getByText(new RegExp(`Cofnięto\\. Nowa rewizja ${revAfterInspectorEdits + 1}\\.`)).waitFor();
    assert.equal(await page.getByLabel("Rozmiar tekstu", { exact: true }).inputValue(), "16");
    await waitSaved(page);

    await canvas.focus();
    await page.keyboard.press("Control+Shift+Z");
    await page.getByText(new RegExp(`Ponowiono\\. Nowa rewizja ${revAfterInspectorEdits + 2}\\.`)).waitFor();
    assert.equal(await page.getByLabel("Rozmiar tekstu", { exact: true }).inputValue(), "28");
    await waitSaved(page);
    const revAfterUndoRedo = await revision(page);
    assert.equal(revAfterUndoRedo, revAfterInspectorEdits + 2);
    recordStep("undo-redo-active-session", {
      ok: true,
      undoRevision: revAfterInspectorEdits + 1,
      redoRevision: revAfterUndoRedo,
    });

    // 7. Reload -> verify persistence and session-local undo stack reset
    await page.reload({ waitUntil: "networkidle" });
    await canvas.waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByRole("treeitem", { name: /Prostokąt 1, rect/i }).waitFor();
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    await page.getByRole("treeitem", { name: /Nagłówek Polski, text/i }).waitFor();
    assert.equal(await revision(page), revAfterUndoRedo);
    assert.ok(
      await page.getByRole("button", { name: "Cofnij" }).first().isDisabled(),
      "expected Cofnij disabled after reload (session-local undo)",
    );
    recordStep("reload-persists-and-resets-undo", {
      ok: true,
      revision: revAfterUndoRedo,
      undoDisabledAfterReload: true,
    });

    // 8. Keyboard focus / Tab navigation + Command Palette (Control+K)
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    const tabsToCanvas = await tabUntil(
      page,
      () => document.activeElement?.getAttribute("aria-label") === "Design canvas",
      80,
    );
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return null;
      return {
        tag: el.tagName,
        label: el.getAttribute("aria-label"),
        matchesFocusVisible: el.matches(":focus-visible"),
        boxShadow: getComputedStyle(el).boxShadow,
      };
    });
    assert.equal(focusInfo?.label, "Design canvas");
    assert.equal(focusInfo?.matchesFocusVisible, true);

    await page.keyboard.press("Control+K");
    const search = page.getByRole("searchbox", { name: "Szukaj polecenia" });
    await search.waitFor();
    await search.fill("zoom");
    await page.getByRole("option", { name: /Powiększ/i }).first().waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog", { name: "Polecenia" }).count(), 0);
    const activeAfterPaletteEsc = await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? null,
    );
    assert.equal(activeAfterPaletteEsc, "Design canvas");
    report.keyboardAudit = {
      tabsToCanvas,
      focusInfo,
      commandPaletteOpenedAndRestoredFocus: true,
    };
    recordStep("keyboard-tab-and-command-palette", {
      ok: true,
      tabsToCanvas,
      matchesFocusVisible: focusInfo.matchesFocusVisible,
      restoredFocusTo: activeAfterPaletteEsc,
    });

    // Capture screenshot of Design view
    await page.screenshot({ path: screenshotPath, fullPage: true });

    // 9. Navigate to /projects and reopen project
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await page.getByText("C1-06 Gate Project").waitFor();

    const tReopenStart = performance.now();
    await page.getByRole("link", { name: "Otwórz projekt" }).first().click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const reopenDesignMs = Math.round(performance.now() - tReopenStart);
    report.timingsMs.reopenDesignMs = reopenDesignMs;

    await page.getByRole("treeitem", { name: /Nagłówek Polski, text/i }).click();
    await page.getByText("Selected Nagłówek Polski (text).").waitFor({ timeout: 5000 });
    assert.equal(await page.getByLabel("Treść tekstu", { exact: true }).inputValue(), "Zażółć gęślą jaźń");
    assert.equal(await page.getByLabel("Rozmiar tekstu", { exact: true }).inputValue(), "28");
    await page.getByRole("treeitem", { name: /Prostokąt 1, rect/i }).click();
    await page.getByText("Selected Prostokąt 1 (rect).").waitFor({ timeout: 5000 });
    assert.equal(await page.getByLabel("Szerokość", { exact: true }).inputValue(), "175");
    assert.equal(await revision(page), revAfterUndoRedo);
    recordStep("reopen-from-projects", {
      ok: true,
      revision: revAfterUndoRedo,
      reopenDesignMs,
    });

    // 10. Export recovery JSON
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    const tExportStart = performance.now();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Eksport odzyskiwania/ }).first().click(),
    ]);
    await download.saveAs(recoveryPath);
    const exportRecoveryMs = Math.round(performance.now() - tExportStart);
    report.timingsMs.exportRecoveryMs = exportRecoveryMs;

    const recoveryJson = JSON.parse(fs.readFileSync(recoveryPath, "utf8"));
    assert.equal(recoveryJson.bundleType, "layouthero-recovery");
    assert.equal(recoveryJson.projectId, projectId);
    const snapshotDocText = recoveryJson.activeSnapshot.documentJson;
    const docJson = JSON.parse(snapshotDocText);
    assert.equal(docJson.manifest.revision, revAfterUndoRedo);
    const pageNodes = docJson.manifest.pages[0].nodes;
    assert.equal(pageNodes.length, 4);
    recordStep("export-recovery-json", {
      ok: true,
      path: path.relative(repoDir, recoveryPath),
      revision: docJson.manifest.revision,
      nodes: pageNodes.length,
      exportRecoveryMs,
    });

    // 11. Render recovery JSON via target/release/lh-cli AND WASM (rectangles profile -> byte-identical PNG)
    const recoveredDocFile = path.join(scratchDir, "recovered.json");
    fs.writeFileSync(recoveredDocFile, snapshotDocText);
    execFileSync(
      lhCliPath,
      [
        "--root",
        scratchDir,
        "--json",
        "render",
        "recovered.json",
        "--width",
        "1280",
        "--height",
        "720",
        "--png",
        "cli-render.png",
      ],
      { cwd: scratchDir },
    );
    const cliPng = fs.readFileSync(path.join(scratchDir, "cli-render.png"));
    fs.writeFileSync(cliPngPath, cliPng);

    const wasmBytes = fs.readFileSync(distWasmPath);
    const wasmRectScene = await renderViaWasm(wasmBytes, snapshotDocText, 1280, 720, "rectangles");
    fs.writeFileSync(wasmPngPath, wasmRectScene.png);
    const rectByteIdentical = cliPng.equals(wasmRectScene.png);
    assert.equal(rectByteIdentical, true, "lh-cli and WASM rectangles PNG must be byte-identical");

    // Also verify full shapes profile parity (lh-adapter --profile shapes vs WASM shapes)
    execFileSync(
      lhAdapterPath,
      [
        "project",
        "--document",
        recoveredDocFile,
        "--width",
        "1280",
        "--height",
        "720",
        "--profile",
        "shapes",
        "--png",
        path.join(scratchDir, "native-shapes.png"),
      ],
      { cwd: scratchDir },
    );
    const nativeShapesPng = fs.readFileSync(path.join(scratchDir, "native-shapes.png"));
    fs.writeFileSync(nativeShapesPngPath, nativeShapesPng);

    const wasmShapesScene = await renderViaWasm(wasmBytes, snapshotDocText, 1280, 720, "shapes");
    fs.writeFileSync(wasmShapesPngPath, wasmShapesScene.png);
    const shapesByteIdentical = nativeShapesPng.equals(wasmShapesScene.png);
    assert.equal(shapesByteIdentical, true, "lh-adapter shapes and WASM shapes PNG must be byte-identical");

    report.renderParity = {
      viewport: [1280, 720],
      revision: wasmRectScene.revision,
      nodes: wasmRectScene.nodes.length,
      rectanglesProfile: {
        cliPngBytes: cliPng.length,
        wasmPngBytes: wasmRectScene.png.length,
        cliSha256: sha256(cliPng),
        wasmSha256: sha256(wasmRectScene.png),
        byteIdentical: rectByteIdentical,
        layoutContentHash: wasmRectScene.layoutContentHash,
        diagnostics: wasmRectScene.diagnostics.map((d) => d.code),
      },
      shapesProfile: {
        nativeAdapterPngBytes: nativeShapesPng.length,
        wasmPngBytes: wasmShapesScene.png.length,
        nativeAdapterSha256: sha256(nativeShapesPng),
        wasmSha256: sha256(wasmShapesScene.png),
        byteIdentical: shapesByteIdentical,
        layoutContentHash: wasmShapesScene.layoutContentHash,
        paintedNodes: wasmShapesScene.nodes.filter((n) => n.painted).map((n) => n.id),
        diagnostics: wasmShapesScene.diagnostics,
      },
    };
    recordStep("headless-cli-and-wasm-render-parity", {
      ok: true,
      rectByteIdentical,
      shapesByteIdentical,
      cliPngBytes: cliPng.length,
      shapesPngBytes: nativeShapesPng.length,
    });

    report.serverMisses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = report.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = report.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(report.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(report.serverMisses, []);

    report.timingsMs.totalWalkthroughMs = Math.round(performance.now() - tStart);
    report.ok = true;
  } finally {
    await context?.close();
    await server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
    fs.rmSync(scratchDir, { recursive: true, force: true });
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

run().catch((error) => {
  report.ok = false;
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exit(1);
});
