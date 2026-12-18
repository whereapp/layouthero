// Local genuine-Chromium product proof for V4 M1-09.03.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-09.03/browser-smoke.mjs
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
const projectTitle = "M1-09.03 Inline Text";
const finalText = "Zażółć gęślą jaźń\n😀 Wklejony tekst\n日本";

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
  schema: "layouthero-m1-09.03-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran with the M1-09.03 implementation in the working tree on top of the recorded commit, before the local scoped commit.",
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
  rendererDiagnostics: [],
  missingGlyphLimitation: null,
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
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    report.chromium = browser.version();
    const context = await browser.newContext({
      viewport: report.viewport,
      permissions: ["clipboard-read", "clipboard-write"],
    });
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
    const inspector = page.locator('aside[aria-label="Inspector"]');
    const toolbar = page.locator(".lh-design-toolbar");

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
      await page.waitForTimeout(120);
      return id;
    }

    async function selectionBounds() {
      const raw = await canvas
        .locator("[data-selection-id]")
        .first()
        .getAttribute("data-selection-bounds");
      return parseBounds(raw);
    }

    async function inlineEditor() {
      const textarea = page.getByLabel(/Edytuj tekst: Tekst 1/);
      await textarea.waitFor({ timeout: 10000 });
      const root = page.locator("[data-inline-editor]").first();
      await root.waitFor();
      return { textarea, root };
    }

    async function canvasFocused() {
      return await page.evaluate(() => {
        const el = document.activeElement;
        return Boolean(el && el.getAttribute("role") === "application");
      });
    }

    async function openProjectDesign() {
      await page.getByRole("navigation", { name: "Workspace stages" })
        .getByRole("link", { name: "Design", exact: true })
        .click();
      await canvas.waitFor();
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
    await openProjectDesign();
    // The stage link opens /design/overview; click the active page tab to get its canonical page route.
    await page.locator(".lh-page-tab--active").click();
    await page.waitForFunction(() => !location.pathname.endsWith("/overview"));
    const designPath = new URL(page.url()).pathname;
    const pageId = designPath.split("/").at(-1);
    assert.ok(pageId && pageId !== "overview", `unexpected design page path ${designPath}`);
    report.routeObserved.push(designPath);

    // Create one existing text layer through the ordinary product toolbar.
    const revisionBeforeCreate = await revision();
    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Created text at revision/).waitFor({ timeout: 10000 });
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await tree.waitFor();
    const revisionAfterCreate = await waitRevisionAbove(revisionBeforeCreate);
    await page.getByRole("button", { name: "Select (V)", exact: true }).click();
    await page.getByRole("button", { name: "Fit page", exact: true }).click();
    await page.waitForTimeout(180);
    const textId = await selectRow(/Tekst 1, text/);
    const bounds = await selectionBounds();
    const cam = await camera();
    const center = await clientOfWorld(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);

    // Pointer double-click opens the inline editor at the camera-scaled node position.
    await page.mouse.dblclick(center.x, center.y);
    const { textarea, root } = await inlineEditor();
    assert.equal(await textarea.evaluate((el) => el.tagName), "TEXTAREA");
    assert.equal(await textarea.evaluate((el) => el === document.activeElement), true);
    assert.equal(await textarea.inputValue(), "");
    assert.equal(await root.getAttribute("data-inline-editor-id"), textId);
    assert.equal(await root.getAttribute("data-inline-editor-page"), pageId);
    assert.equal(await root.getAttribute("data-inline-editor-world"), bounds.raw);
    const expectedLeft = (bounds.x - cam.x) * cam.zoom;
    const expectedTop = (bounds.y - cam.y) * cam.zoom;
    const expectedWidth = bounds.width * cam.zoom;
    const expectedMinHeight = bounds.height * cam.zoom;
    const style = await root.evaluate((el) => ({
      left: parseFloat(el.style.left),
      top: parseFloat(el.style.top),
      width: parseFloat(el.style.width),
      minHeight: parseFloat(el.style.minHeight),
    }));
    const selectionStyle = await canvas.locator("[data-selection-id]").first().evaluate((el) => ({
      left: parseFloat(el.style.left),
      top: parseFloat(el.style.top),
      width: parseFloat(el.style.width),
      height: parseFloat(el.style.height),
    }));
    // The selection box and inline editor both use the live camera; data-camera is rounded for display.
    assert.ok(Math.abs(style.left - selectionStyle.left) < 0.01, `left ${style.left} vs ${selectionStyle.left}`);
    assert.ok(Math.abs(style.top - selectionStyle.top) < 0.01, `top ${style.top} vs ${selectionStyle.top}`);
    assert.ok(Math.abs(style.width - selectionStyle.width) < 0.01, `width ${style.width} vs ${selectionStyle.width}`);
    assert.ok(
      Math.abs(style.minHeight - selectionStyle.height) < 0.01,
      `minHeight ${style.minHeight} vs ${selectionStyle.height}`,
    );
    assert.ok(Math.abs(style.left - expectedLeft) < 1, `left ${style.left} vs ${expectedLeft}`);
    assert.ok(Math.abs(style.top - expectedTop) < 1, `top ${style.top} vs ${expectedTop}`);
    assert.ok(Math.abs(style.width - expectedWidth) < 1, `width ${style.width} vs ${expectedWidth}`);
    assert.ok(
      Math.abs(style.minHeight - expectedMinHeight) < 1,
      `minHeight ${style.minHeight} vs ${expectedMinHeight}`,
    );
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), "");
    const shotOpen = await shot("01-inline-open.png");
    recordStep("pointer-double-click-opens-positioned-editor", {
      textId,
      pageId,
      bounds,
      camera: cam,
      editorStyle: style,
      expected: {
        left: expectedLeft,
        top: expectedTop,
        width: expectedWidth,
        minHeight: expectedMinHeight,
      },
      revision: await revision(),
      evidence: shotOpen,
    });

    // Real Chromium input, newline, emoji, clipboard paste and CDP IME composition.
    await textarea.evaluate((el) => {
      window.__inlineEvents = [];
      for (const type of ["compositionstart", "compositionupdate", "compositionend", "input", "beforeinput"]) {
        el.addEventListener(type, (event) => {
          window.__inlineEvents.push({
            type,
            data: typeof event.data === "string" ? event.data : null,
            value: el.value,
          });
        });
      }
    });
    const revisionBeforeDraft = await revision();
    await page.keyboard.insertText("Zażółć gęślą jaźń");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("😀");
    await page.evaluate(async () => {
      await navigator.clipboard.writeText("Wklejony tekst");
    });
    await page.keyboard.press("Control+V");
    await page.waitForFunction(
      () => document.querySelector("[data-inline-editor] textarea")?.value.includes("Wklejony tekst"),
      undefined,
      { timeout: 5000 },
    );
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
      text: "にほん",
      selectionStart: 3,
      selectionEnd: 3,
    });
    await page.waitForTimeout(100);
    const duringComposition = await textarea.inputValue();
    await cdp.send("Input.insertText", { text: "日本" });
    await page.waitForTimeout(120);
    const afterComposition = await textarea.inputValue();
    const draftValue = await textarea.inputValue();
    const events = await textarea.evaluate((el) => window.__inlineEvents ?? []);
    assert.ok(draftValue.includes("Zażółć gęślą jaźń"), "Polish text missing from draft");
    assert.ok(draftValue.includes("\n"), "newline missing from draft");
    assert.ok(draftValue.includes("😀"), "emoji missing from draft");
    assert.ok(draftValue.includes("Wklejony tekst"), "pasted text missing from draft");
    assert.ok(draftValue.includes("日本"), "IME text missing from draft");
    assert.ok(events.some((event) => event.type === "compositionstart"), "no compositionstart event");
    assert.ok(events.some((event) => event.type === "compositionend"), "no compositionend event");
    assert.ok(events.some((event) => event.type === "input"), "no input event");
    assert.equal(await revision(), revisionBeforeDraft);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), "");
    const shotDraft = await shot("02-inline-draft.png");
    recordStep("real-input-paste-ime-stay-local", {
      revisionBeforeDraft,
      revisionAfterDraft: await revision(),
      duringComposition,
      afterComposition,
      draftValue,
      committedInspectorValue: await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(),
      events,
      evidence: shotDraft,
    });

    // Escape cancels the local draft without a revision change and returns focus.
    await textarea.press("Escape");
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });
    assert.equal(await canvasFocused(), true);
    assert.equal(await revision(), revisionBeforeDraft);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), "");
    const shotCancel = await shot("03-cancelled.png");
    recordStep("escape-cancels-without-revision-change", {
      revisionBefore: revisionBeforeDraft,
      revisionAfter: await revision(),
      focusReturnedToCanvas: await canvasFocused(),
      committedInspectorValue: await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(),
      evidence: shotCancel,
    });

    // Keyboard Enter reopens the selected text layer; paste the final text and commit once.
    await page.keyboard.press("Enter");
    const reopened = await inlineEditor();
    assert.equal(await reopened.textarea.inputValue(), "");
    await page.evaluate(async (value) => {
      await navigator.clipboard.writeText(value);
    }, finalText);
    await page.keyboard.press("Control+V");
    await page.waitForFunction(
      (expected) => document.querySelector("[data-inline-editor] textarea")?.value === expected,
      finalText,
      { timeout: 5000 },
    );
    assert.equal(await reopened.textarea.inputValue(), finalText);
    const shotBeforeCommit = await shot("04-before-commit.png");
    const revisionBeforeCommit = await revision();
    await page.getByRole("button", { name: "Zatwierdź tekst", exact: true }).click();
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });
    const revisionAfterCommit = await waitRevisionAbove(revisionBeforeCommit);
    assert.equal(revisionAfterCommit, revisionBeforeCommit + 1);
    assert.equal(await canvasFocused(), true);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), finalText);
    await tree.getByRole("treeitem", { name: /Tekst 1, text/ }).waitFor();
    await page.waitForFunction(
      (expected) => document.querySelector('[role="application"]')?.getAttribute("data-scene-revision") === expected,
      String(revisionAfterCommit),
      { timeout: 10000 },
    );
    const shotCommitted = await shot("05-committed.png");
    recordStep("explicit-commit-once-and-focus-return", {
      revisionBeforeCommit,
      revisionAfterCommit,
      committedInspectorValue: await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(),
      focusReturnedToCanvas: await canvasFocused(),
      evidence: shotCommitted,
    });

    // Read renderer diagnostics honestly (emoji may not be in the pinned font chain).
    const diagnosticsDetails = page.locator(".lh-canvas-root details.lh-canvas-diagnostics");
    assert.ok((await diagnosticsDetails.count()) > 0, "expected renderer diagnostics for unsupported glyphs");
    await diagnosticsDetails.locator("summary").click();
    const items = await diagnosticsDetails.locator("li").allTextContents();
    report.rendererDiagnostics = items;
    await shot("06-renderer-diagnostics.png");
    const missingGlyph = report.rendererDiagnostics.filter((line) => line.includes("MISSING_GLYPH"));
    assert.ok(missingGlyph.length > 0, "expected MISSING_GLYPH diagnostic for emoji/CJK");
    report.missingGlyphLimitation = {
      observed: missingGlyph.length > 0,
      lines: missingGlyph,
      note:
        "The document text keeps Polish Unicode, newline, emoji and IME characters. The pinned renderer font chain (Inter Regular + Noto Sans Hebrew + Amiri Arabic) has no emoji or Han glyphs, so the renderer reports MISSING_GLYPH for U+1F600, U+65E5 and U+672C and paints .notdef for those codepoints.",
    };
    recordStep("renderer-diagnostics-recorded", {
      diagnostics: report.rendererDiagnostics,
      missingGlyph,
      documentTextPreserved: await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(),
    });

    // Reopen the inline editor and verify the committed text is preserved.
    await canvas.focus();
    await page.keyboard.press("Enter");
    const reopenedEditor = await inlineEditor();
    assert.equal(await reopenedEditor.textarea.inputValue(), finalText);
    const shotReopenedEditor = await shot("07-reopened-editor.png");
    const revisionBeforeReopenCancel = await revision();
    await reopenedEditor.textarea.press("Escape");
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });
    assert.equal(await revision(), revisionBeforeReopenCancel);
    recordStep("reopen-preserves-text", {
      reopenedValue: finalText,
      revisionBeforeCancel: revisionBeforeReopenCancel,
      revisionAfterCancel: await revision(),
      evidence: shotReopenedEditor,
    });

    // Save (or wait for autosave), navigate away, reopen the project, and verify persistence plus undo/redo.
    const saveButton = page.getByRole("button", { name: "Zapisz", exact: true });
    if (await saveButton.isEnabled()) await saveButton.click();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor({ timeout: 10000 });
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: projectTitle, exact: true }).waitFor();
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await openProjectDesign();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    report.routeObserved.push(new URL(page.url()).pathname);
    await tree.getByRole("treeitem", { name: /Tekst 1, text/ }).waitFor();
    await selectRow(/Tekst 1, text/);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), finalText);
    await canvas.focus();
    await page.keyboard.press("Enter");
    const persistedEditor = await inlineEditor();
    assert.equal(await persistedEditor.textarea.inputValue(), finalText);
    const shotReopenedProject = await shot("08-reopened-project.png");
    await persistedEditor.textarea.press("Escape");
    await page.getByLabel(/Edytuj tekst: Tekst 1/).waitFor({ state: "detached", timeout: 5000 });

    const revisionBeforeUndo = await revision();
    await toolbar.getByRole("button", { name: "Cofnij", exact: true }).click();
    const revisionAfterUndo = await waitRevisionAbove(revisionBeforeUndo);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), "");
    const revisionBeforeRedo = await revision();
    await toolbar.getByRole("button", { name: "Ponów", exact: true }).click();
    const revisionAfterRedo = await waitRevisionAbove(revisionBeforeRedo);
    assert.equal(await inspector.getByLabel("Treść tekstu", { exact: true }).inputValue(), finalText);
    const shotUndo = await shot("09-undo-redo.png");
    recordStep("save-reopen-persists-text-and-undo-redo", {
      persistedInspectorValue: finalText,
      persistedEditorValue: finalText,
      revisionBeforeUndo,
      revisionAfterUndo,
      revisionAfterRedo,
      afterUndoInspectorValue: "",
      afterRedoInspectorValue: finalText,
      evidence: shotReopenedProject,
      undoEvidence: shotUndo,
    });

    // Locked layer: pointer double-click must not open or write.
    await selectRow(/Tekst 1, text/);
    const lockCheckbox = inspector.getByLabel("Zablokowana", { exact: true });
    const revisionBeforeLock = await revision();
    await lockCheckbox.check();
    const revisionAfterLock = await waitRevisionAbove(revisionBeforeLock);
    await canvas.scrollIntoViewIfNeeded();
    const lockedBounds = await selectionBounds();
    const lockedCenter = await clientOfWorld(
      lockedBounds.x + lockedBounds.width / 2,
      lockedBounds.y + lockedBounds.height / 2,
    );
    await page.mouse.dblclick(lockedCenter.x, lockedCenter.y);
    await page.waitForTimeout(160);
    const lockedStatus = await page.locator(".lh-canvas-status").textContent();
    assert.equal(await page.getByLabel(/Edytuj tekst: Tekst 1/).count(), 0);
    assert.equal(await revision(), revisionAfterLock);
    assert.match(String(lockedStatus), /Tekst 1 is locked\./);
    const shotLocked = await shot("10-locked-blocked.png");
    recordStep("locked-layer-blocks-inline-open", {
      revisionBeforeLock,
      revisionAfterLock,
      revisionAfterDoubleClick: await revision(),
      status: lockedStatus,
      evidence: shotLocked,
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
