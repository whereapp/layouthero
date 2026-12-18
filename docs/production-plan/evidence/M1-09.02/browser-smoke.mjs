// Local genuine-Chromium product proof for V4 M1-09.02.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-09.02/browser-smoke.mjs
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
const projectTitle = "M1-09.02 Mixed Geometry";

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

function normalized(ids) {
  return [...new Set(ids)].sort();
}

function parseBounds(raw) {
  const [x, y, width, height] = String(raw).split(",").map(Number);
  assert.ok([x, y, width, height].every(Number.isFinite), `invalid bounds ${raw}`);
  return { raw, x, y, width, height };
}

const report = {
  schema: "layouthero-m1-09.02-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran with the M1-09.02 implementation in the working tree on top of the recorded commit, before the local scoped commit.",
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
    note: "All clicks and keyboard input use real Playwright input without force.",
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
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    report.chromium = browser.version();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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

    const canvas = page.getByRole("application", { name: "Design canvas" });
    const tree = page.getByRole("tree", { name: "Layers" });
    const inspector = page.locator('aside[aria-label="Inspector"]');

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

    async function readSingleGeometry() {
      const read = async (label) =>
        Number(await inspector.getByLabel(label, { exact: true }).inputValue());
      return {
        x: await read("X"),
        y: await read("Y"),
        width: await read("Szerokość"),
        height: await read("Wysokość"),
      };
    }

    async function selectionBounds() {
      const raw = await canvas
        .locator("[data-selection-id]")
        .first()
        .getAttribute("data-selection-bounds");
      return parseBounds(raw);
    }

    async function readMultiInspector() {
      const selectionIdsRaw = await inspector
        .locator("[data-selection-ids]")
        .first()
        .getAttribute("data-selection-ids");
      const selectionIds = (selectionIdsRaw ?? "").split(/\s+/).filter(Boolean);
      const countText = (await inspector.locator(".lh-inspector-selection").innerText()).trim();
      const fields = {};
      for (const [key, label] of [
        ["x", "X"],
        ["y", "Y"],
        ["width", "Szerokość"],
        ["height", "Wysokość"],
      ]) {
        const input = inspector.getByLabel(label, { exact: true });
        fields[key] = {
          value: await input.inputValue(),
          placeholder: await input.getAttribute("placeholder"),
          mixed: await input.getAttribute("data-mixed"),
          disabled: await input.isDisabled(),
          ariaInvalid: await input.getAttribute("aria-invalid"),
          ariaDescribedBy: await input.getAttribute("aria-describedby"),
        };
      }
      return { selectionIdsRaw, selectionIds, countText, fields };
    }

    async function assertCanvasCenter(point, label) {
      const hit = await page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return { tag: el?.tagName ?? null, cls: typeof el?.className === "string" ? el.className : null };
        },
        point,
      );
      assert.equal(hit.cls, "lh-canvas-view", `${label} did not hit canvas: ${JSON.stringify(hit)}`);
    }

    async function clickTwoRects(c1, c2, id1, id2) {
      await page.mouse.click(c1.x, c1.y);
      await page.waitForFunction(
        (expected) =>
          document
            .querySelector('aside[aria-label="Inspector"] [data-selection-id]')
            ?.getAttribute("data-selection-id") === expected,
        id1,
      );
      await page.keyboard.down("Shift");
      await page.mouse.click(c2.x, c2.y);
      await page.keyboard.up("Shift");
      await page.waitForFunction(
        () => document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length === 2,
      );
      await page.waitForTimeout(140);
      const multi = await readMultiInspector();
      assert.deepEqual(normalized(multi.selectionIds), normalized([id1, id2]));
      assert.equal(multi.countText, "2 warstw zaznaczonych.");
      return multi;
    }

    async function marqueeTwoRects(box1, box2, id1, id2) {
      const left = Math.min(box1.x, box2.x);
      const top = Math.min(box1.y, box2.y);
      const right = Math.max(box1.x + box1.width, box2.x + box2.width);
      const bottom = Math.max(box1.y + box1.height, box2.y + box2.height);
      const rawStart = await clientOfWorld(left - 4, top - 4);
      const rawEnd = await clientOfWorld(right + 4, bottom + 4);
      const view = await canvas.boundingBox();
      assert.ok(view, "canvas view missing before marquee");
      const clampPoint = (point) => ({
        x: Math.max(view.x + 6, Math.min(view.x + view.width - 6, point.x)),
        y: Math.max(view.y + 6, Math.min(view.y + view.height - 6, point.y)),
      });
      const start = clampPoint(rawStart);
      const end = clampPoint(rawEnd);
      await assertCanvasCenter(start, "marquee start");
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
      await page.mouse.move(end.x, end.y, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction(
        () => document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length === 2,
      );
      await page.waitForTimeout(140);
      const multi = await readMultiInspector();
      assert.deepEqual(normalized(multi.selectionIds), normalized([id1, id2]));
      assert.equal(multi.countText, "2 warstw zaznaczonych.");
      return multi;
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
    report.routeObserved.push(new URL(page.url()).pathname);

    // Create two root rectangles with differing widths through the product toolbar and inspector.
    const revisionBeforeCreate = await revision();
    await page.getByRole("button", { name: "Prostokąt (R)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Created rectangle at revision/).waitFor({ timeout: 10000 });
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.waitForTimeout(160);
    const revisionAfterFirst = await revision();
    await page.getByRole("button", { name: "Prostokąt (R)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await waitRevisionAbove(revisionAfterFirst);
    await page.getByRole("button", { name: "Select (V)", exact: true }).click();
    await page.getByRole("button", { name: "Fit page", exact: true }).click();
    await page.waitForTimeout(150);
    await tree.getByRole("treeitem", { name: /Prostokąt 1, rect/ }).waitFor();
    await tree.getByRole("treeitem", { name: /Prostokąt 2, rect/ }).waitFor();

    const rect1Id = await selectRow(/Prostokąt 1, rect/);
    const g1Initial = await readSingleGeometry();
    let row2Id = await selectRow(/Prostokąt 2, rect/);
    const g2Initial = await readSingleGeometry();
    assert.notEqual(rect1Id, row2Id);
    assert.equal(g1Initial.width, 120);
    assert.equal(g2Initial.width, 120);
    assert.equal(g1Initial.height, 80);
    assert.equal(g2Initial.height, 80);

    await selectRow(/Prostokąt 1, rect/);
    assert.equal(await inspector.getByLabel("X", { exact: true }).inputValue(), String(g1Initial.x));
    const revisionBeforeWidthEdit = await revision();
    await inspector.getByLabel("Szerokość", { exact: true }).fill("80");
    const revisionAfterWidthEdit = await waitRevisionAbove(revisionBeforeWidthEdit);
    assert.equal(await inspector.getByLabel("Szerokość", { exact: true }).inputValue(), "80");
    const g1 = await readSingleGeometry();
    assert.deepEqual(g1, { ...g1Initial, width: 80 });

    row2Id = await selectRow(/Prostokąt 2, rect/);
    const g2 = await readSingleGeometry();
    assert.deepEqual(g2, g2Initial);
    assert.notEqual(g1.width, g2.width);
    recordStep("setup-two-different-widths", {
      ids: { rect1: rect1Id, rect2: row2Id },
      initial: { rect1: g1Initial, rect2: g2Initial },
      afterWidthEdit: { rect1: g1, rect2: g2 },
      revision: {
        beforeCreate: revisionBeforeCreate,
        beforeWidthEdit: revisionBeforeWidthEdit,
        afterWidthEdit: revisionAfterWidthEdit,
      },
    });

    // Compute real canvas centers for Shift multi-selection.
    await selectRow(/Prostokąt 1, rect/);
    const b1 = await selectionBounds();
    await selectRow(/Prostokąt 2, rect/);
    const b2 = await selectionBounds();
    const c1 = await clientOfWorld(b1.x + b1.width / 2, b1.y + b1.height / 2);
    const c2 = await clientOfWorld(b2.x + b2.width / 2, b2.y + b2.height / 2);
    await assertCanvasCenter(c1, "rect 1 center");
    await assertCanvasCenter(c2, "rect 2 center");
    let multi = await clickTwoRects(c1, c2, rect1Id, row2Id);
    assert.equal(multi.fields.width.mixed, "true");
    assert.equal(multi.fields.width.placeholder, "Różne");
    assert.equal(multi.fields.width.value, "");
    assert.match(multi.fields.width.ariaDescribedBy ?? "", /-width-mixed$/);
    assert.equal(multi.fields.height.value, "80");
    assert.equal(multi.fields.height.mixed, "false");
    assert.equal(multi.fields.height.disabled, false);
    const shotMixed = await shot("01-mixed-before.png");
    recordStep("multi-selection-mixed-accessible", {
      selection: multi.selectionIds,
      countText: multi.countText,
      fields: multi.fields,
      evidence: shotMixed,
    });

    // Failure atomicity in the real product: invalid width 0 cannot commit a partial batch.
    const revisionBeforeFailure = await revision();
    const widthInput = inspector.getByLabel("Szerokość", { exact: true });
    await widthInput.fill("0");
    const alertText = (await inspector.getByRole("alert").innerText()).trim();
    assert.match(alertText, /smaller than 1 CSS px/i);
    assert.equal(await widthInput.getAttribute("aria-invalid"), "true");
    assert.equal(await revision(), revisionBeforeFailure);
    const shotFailure = await shot("02-failure-atomicity.png");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    assert.equal(await inspector.getByRole("alert").count(), 0);
    assert.equal(await widthInput.inputValue(), "");
    assert.equal(await widthInput.getAttribute("data-mixed"), "true");
    assert.equal(await widthInput.getAttribute("aria-invalid"), null);
    assert.equal(await revision(), revisionBeforeFailure);
    recordStep("invalid-width-failure-atomicity", {
      input: "0",
      alert: alertText,
      revisionBefore: revisionBeforeFailure,
      revisionAfter: await revision(),
      widthsAfterFailure: { rect1: g1.width, rect2: g2.width },
      escapedDraftCleared: true,
      evidence: shotFailure,
    });

    // Exact X-only case: one batch changes X on both differing-width rects, widths preserved.
    const xInput = inspector.getByLabel("X", { exact: true });
    const xBefore = multi.fields.x.value;
    await xInput.fill("100");
    await inspector.getByText("Zmieniono X dla 2 warstw.").waitFor();
    const revisionAfterX = await revision();
    assert.equal(revisionAfterX, revisionBeforeFailure + 1);
    const xAfter = await readMultiInspector();
    assert.equal(xAfter.fields.x.value, "100");
    assert.equal(xAfter.fields.x.mixed, "false");
    assert.equal(xAfter.fields.width.mixed, "true");
    assert.equal(xAfter.fields.width.placeholder, "Różne");
    assert.equal(xAfter.fields.height.value, "80");
    const shotApplied = await shot("03-x-only-applied.png");
    const g1AfterX = { x: 100, y: g1.y, width: 80, height: g1.height };
    const g2AfterX = { x: 100, y: g2.y, width: 120, height: g2.height };
    await selectRow(/Prostokąt 1, rect/);
    assert.deepEqual(await readSingleGeometry(), g1AfterX);
    await selectRow(/Prostokąt 2, rect/);
    assert.deepEqual(await readSingleGeometry(), g2AfterX);
    recordStep("x-only-batch-preserves-widths", {
      xBeforeField: xBefore,
      targetX: 100,
      revisionBefore: revisionBeforeFailure,
      revisionAfter: revisionAfterX,
      revisionDelta: revisionAfterX - revisionBeforeFailure,
      rect1Before: g1,
      rect2Before: g2,
      rect1After: g1AfterX,
      rect2After: g2AfterX,
      widthsPreserved: g1AfterX.width === g1.width && g2AfterX.width === g2.width,
      evidence: shotApplied,
    });

    // One undo reverses both node updates from the single batch.
    await tree.focus();
    await page.keyboard.press("Control+z");
    await page.getByText(/Cofnięto\. Nowa rewizja \d+\./).waitFor();
    const revisionAfterUndo = await revision();
    assert.ok(revisionAfterUndo > revisionAfterX);
    await selectRow(/Prostokąt 1, rect/);
    const g1Undo = await readSingleGeometry();
    await selectRow(/Prostokąt 2, rect/);
    const g2Undo = await readSingleGeometry();
    assert.deepEqual(g1Undo, g1);
    assert.deepEqual(g2Undo, g2);
    await page.getByRole("button", { name: "Select (V)", exact: true }).click();
    const multiUndo = await clickTwoRects(c1, c2, rect1Id, row2Id);
    const expectedXUndoValue = g1.x === g2.x ? String(g1.x) : "";
    assert.equal(multiUndo.fields.x.value, expectedXUndoValue);
    assert.equal(multiUndo.fields.x.mixed, g1.x === g2.x ? "false" : "true");
    assert.equal(multiUndo.fields.width.mixed, "true");
    const shotUndo = await shot("04-after-single-undo.png");
    recordStep("single-undo-restores-both", {
      revisionBeforeUndo: revisionAfterX,
      revisionAfterUndo,
      rect1Restored: g1Undo,
      rect2Restored: g2Undo,
      expectedOriginal: { rect1: g1, rect2: g2 },
      widthsPreserved: g1Undo.width === g1.width && g2Undo.width === g2.width,
      multiFieldAfterUndo: multiUndo.fields,
      evidence: shotUndo,
    });

    // Redo the X batch once, then persist and reopen the project through the product routes.
    await tree.focus();
    await page.keyboard.press("Control+Shift+z");
    await page.getByText(/Ponowiono\. Nowa rewizja \d+\./).waitFor();
    await selectRow(/Prostokąt 1, rect/);
    assert.deepEqual(await readSingleGeometry(), g1AfterX);
    await selectRow(/Prostokąt 2, rect/);
    assert.deepEqual(await readSingleGeometry(), g2AfterX);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const revisionBeforeReopen = await revision();

    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: projectTitle, exact: true }).waitFor();
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await canvas.waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await tree.waitFor();
    report.routeObserved.push(new URL(page.url()).pathname);
    await tree.getByRole("treeitem", { name: /Prostokąt 1, rect/ }).waitFor();
    await tree.getByRole("treeitem", { name: /Prostokąt 2, rect/ }).waitFor();
    const reopenedRect1Id = await selectRow(/Prostokąt 1, rect/);
    const g1Reopened = await readSingleGeometry();
    const reopenedRect2Id = await selectRow(/Prostokąt 2, rect/);
    const g2Reopened = await readSingleGeometry();
    assert.deepEqual(g1Reopened, g1AfterX);
    assert.deepEqual(g2Reopened, g2AfterX);
    assert.deepEqual(normalized([reopenedRect1Id, reopenedRect2Id]), normalized([rect1Id, row2Id]));

    await selectRow(/Prostokąt 1, rect/);
    const rb1 = await selectionBounds();
    await selectRow(/Prostokąt 2, rect/);
    const rb2 = await selectionBounds();
    const multiReopened = await marqueeTwoRects(
      rb1,
      rb2,
      reopenedRect1Id,
      reopenedRect2Id,
    );
    assert.equal(multiReopened.fields.x.value, "100");
    assert.equal(multiReopened.fields.x.mixed, "false");
    assert.equal(multiReopened.fields.width.mixed, "true");
    assert.equal(multiReopened.fields.width.placeholder, "Różne");
    assert.equal(multiReopened.fields.height.value, "80");
    const shotReopen = await shot("05-reopened.png");
    recordStep("reopen-preserves-x-batch-and-widths", {
      revisionBeforeReopen,
      revisionAfterReopen: await revision(),
      rect1: g1Reopened,
      rect2: g2Reopened,
      widths: { rect1: g1Reopened.width, rect2: g2Reopened.width },
      multiFieldAfterReopen: multiReopened.fields,
      evidence: shotReopen,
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
  } finally {
    await browser?.close();
    await server.close();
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
