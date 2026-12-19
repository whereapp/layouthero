// Local follow-up browser proof for M1-08.01 and M1-08.02 in the ordinary product route.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-08/followup/walkthrough.mjs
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
  const text = await page.getByText(/^Revision \d+$/).first().textContent();
  return Number(String(text).replace("Revision ", ""));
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

function normalized(ids) {
  return [...new Set(ids)].sort();
}

function parseBounds(raw) {
  const [x, y, width, height] = String(raw).split(",").map(Number);
  assert.ok([x, y, width, height].every(Number.isFinite), `invalid bounds ${raw}`);
  return { raw, x, y, width, height };
}

const report = {
  schema: "layouthero-m1-08-followup-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Walkthrough ran with the ID exposure fix applied in the working tree on top of the recorded commit, before the local commit.",
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/overview",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  viewport: { width: 1440, height: 900 },
  profile: { mode: "fresh temporary persistent Chromium user-data-dir", removedAfterRun: false },
  account: "none",
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "All pointer clicks, drags, wheel zooms and keyboard presses use real Playwright input without force.",
  },
  checks: [],
  serverMisses: [],
  error: null,
};

const checkSpecs = [
  [
    "m1-08-01-keyboard-25",
    "M1-08.01: keyboard selection of a nested object at 25% with layers, canvas and inspector showing the same ID",
  ],
  [
    "m1-08-01-keyboard-400",
    "M1-08.01: keyboard selection of a nested object at 400% with layers, canvas and inspector showing the same ID",
  ],
  [
    "m1-08-02-marquee-shift",
    "M1-08.02: marquee selection of two rects plus Shift add and Shift remove with synchronized IDs",
  ],
  [
    "m1-08-02-fit-selection",
    "M1-08.02: Fit selection frames the two selected rects inside the viewport and preserves their IDs",
  ],
  [
    "m1-08-02-locked-drag",
    "M1-08.02: locked rect stays immobile during a real drag and keeps its bounds after undo",
  ],
  [
    "m1-08-02-page-isolation",
    "M1-08.02: active page isolation when adding a page, creating a frame there and switching back",
  ],
];
const results = new Map();
function setResult(id, data) {
  if (!checkSpecs.some(([key]) => key === id)) throw new Error(`unknown check id ${id}`);
  results.set(id, { id, ...data });
}

function screenshotRel(file) {
  return `followup/screenshots/${file}`;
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
  report.chromiumPath = executablePath;
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-m1-08-followup-profile-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless: true,
      viewport: { width: 1440, height: 900 },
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

    async function shot(targetPage, file) {
      await targetPage.evaluate(() => window.scrollTo(0, 0));
      await targetPage.waitForTimeout(80);
      await targetPage.screenshot({ path: path.join(screenshotsDir, file), fullPage: false });
      return screenshotRel(file);
    }

    async function camera() {
      const raw = await canvas.getAttribute("data-camera");
      const [x, y, zoom] = String(raw).split(",").map(Number);
      assert.ok([x, y, zoom].every(Number.isFinite), `invalid camera ${raw}`);
      return { x, y, zoom, raw };
    }

    async function zoomLabel() {
      return String(await page.locator(".lh-canvas-zoom").textContent()).trim();
    }

    async function setZoom(target) {
      await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
      await page.waitForTimeout(60);
      const box = await canvas.boundingBox();
      assert.ok(box, "canvas bounding box missing for zoom");
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;
      for (let i = 0; i < 80; i += 1) {
        const current = await camera();
        if (Math.abs(current.zoom - target) < 0.001) break;
        const rawDelta = -Math.log(target / current.zoom) / 0.0025;
        const deltaY = Math.max(-240, Math.min(240, Math.round(rawDelta * 100) / 100));
        await page.mouse.move(centerX, centerY);
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, deltaY);
        await page.keyboard.up("Control");
        await page.waitForTimeout(30);
      }
      const final = await camera();
      assert.ok(
        Math.abs(final.zoom - target) < 0.006,
        `zoom ${final.zoom} did not reach ${target}`,
      );
      return final;
    }

    async function clientOfWorld(wx, wy) {
      const cam = await camera();
      const box = await canvas.boundingBox();
      assert.ok(box, "canvas bounding box missing");
      return { x: box.x + (wx - cam.x) * cam.zoom, y: box.y + (wy - cam.y) * cam.zoom };
    }

    async function readSelectionSync(treeLocator) {
      let treeRows = [];
      let activeDescendant = null;
      if (treeLocator && (await treeLocator.count()) > 0) {
        treeRows = await treeLocator
          .locator('[role="treeitem"][aria-selected="true"]')
          .evaluateAll((els) =>
            els.map((el) => ({
              id: el.getAttribute("data-node-id"),
              label: el.getAttribute("aria-label"),
              domId: el.id,
              level: el.getAttribute("aria-level"),
            })),
          );
        activeDescendant = await treeLocator.getAttribute("aria-activedescendant");
      }
      const canvasIds = await canvas
        .locator("[data-selection-id]")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-selection-id")));
      const inspector = page.locator('aside[aria-label="Inspector"]');
      const inspectorSingleIds = await inspector
        .locator("[data-selection-id]")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-selection-id")));
      const inspectorIdsRaw = await inspector
        .locator("[data-selection-ids]")
        .first()
        .getAttribute("data-selection-ids")
        .catch(() => null);
      const inspectorIds = inspectorIdsRaw ? inspectorIdsRaw.split(/\s+/).filter(Boolean) : [];
      const inspectorText = (await inspector.innerText()).replace(/\s+/g, " ").trim().slice(0, 240);
      return {
        treeRows,
        activeDescendant,
        canvasIds,
        inspectorSingleIds,
        inspectorIdsRaw,
        inspectorIds,
        inspectorText,
      };
    }

    function assertSync(sync, expectedIds, label) {
      const expected = normalized(expectedIds);
      assert.deepEqual(
        normalized(sync.treeRows.map((row) => row.id)),
        expected,
        `${label}: layer tree selected IDs differ`,
      );
      assert.deepEqual(normalized(sync.canvasIds), expected, `${label}: canvas selected IDs differ`);
      assert.deepEqual(normalized(sync.inspectorIds), expected, `${label}: inspector selected IDs differ`);
      if (expected.length === 1) {
        assert.deepEqual(
          sync.inspectorSingleIds,
          expected,
          `${label}: inspector single data-selection-id differs`,
        );
        assert.equal(sync.treeRows.length, 1, `${label}: expected one selected tree row`);
        assert.equal(
          sync.activeDescendant,
          sync.treeRows[0].domId,
          `${label}: aria-activedescendant does not point at the selected tree row`,
        );
        assert.equal(sync.inspectorIdsRaw, expected[0], `${label}: inspector ID list differs`);
      } else {
        assert.equal(
          sync.inspectorSingleIds.length,
          0,
          `${label}: inspector must not expose a single data-selection-id for ${expected.length} selections`,
        );
        if (expected.length === 0) {
          assert.equal(sync.inspectorIdsRaw, "", `${label}: inspector empty ID list is not empty`);
          assert.equal(sync.treeRows.length, 0, `${label}: expected no selected tree rows`);
          assert.equal(sync.canvasIds.length, 0, `${label}: expected no canvas selection boxes`);
        }
      }
    }

    async function selectTreeKeyboard(tree, index) {
      await tree.focus();
      await page.keyboard.press("Home");
      for (let i = 0; i < index; i += 1) {
        await page.keyboard.press("ArrowDown");
      }
      await page.keyboard.press("Enter");
      await page.waitForTimeout(140);
    }

    async function selectTreeRow(tree, nameRe) {
      const row = tree.getByRole("treeitem", { name: nameRe });
      const id = await row.getAttribute("data-node-id");
      assert.ok(id, `tree row ${nameRe} is missing data-node-id`);
      await row.scrollIntoViewIfNeeded();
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
      const raw = await canvas.locator("[data-selection-id]").first().getAttribute("data-selection-bounds");
      return parseBounds(raw);
    }

    // Ordinary product route: /projects -> /projects/new -> /p/:id/plan -> /p/:id/design/overview.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    report.routeObserved.push(new URL(page.url()).pathname);
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/projects/new");
    report.routeObserved.push(new URL(page.url()).pathname);
    await page.getByTestId("starter-option-kit-saas").click();
    await page.getByLabel("Nazwa projektu").fill("M1-08 Follow-up");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const planPath = new URL(page.url()).pathname;
    assert.match(planPath, /^\/p\/[^/]+\/plan$/);
    const projectId = planPath.split("/")[2];
    assert.ok(projectId);
    report.routeObserved.push(planPath);
    await stageLink(page, "Design");
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const overviewPath = new URL(page.url()).pathname;
    assert.equal(overviewPath, `/p/${projectId}/design/overview`);
    report.routeObserved.push(overviewPath);
    let tree = page.getByRole("tree", { name: "Layers" }).first();
    await tree.waitFor();
    const starterRows = await tree
      .getByRole("treeitem")
      .evaluateAll((els) =>
        els.map((el) => ({
          id: el.getAttribute("data-node-id"),
          label: el.getAttribute("aria-label"),
          level: el.getAttribute("aria-level"),
        })),
      );
    const workspaceTitleRow = starterRows.find((row) => /^Workspace Title, text$/.test(row.label ?? ""));
    const mrrValueRow = starterRows.find((row) => /^MRR Value, text$/.test(row.label ?? ""));
    const mrrCardRow = starterRows.find((row) => /^MRR Card, frame$/.test(row.label ?? ""));
    assert.ok(workspaceTitleRow && mrrValueRow && mrrCardRow, "starter kit nested rows missing");
    const workspaceTitleIndex = starterRows.indexOf(workspaceTitleRow);
    const mrrValueIndex = starterRows.indexOf(mrrValueRow);
    assert.ok(Number(workspaceTitleRow.level) >= 2 && Number(mrrValueRow.level) >= 2);

    // --- M1-08.01 at 25%: keyboard-select nested Workspace Title (depth 3). ---
    await page.getByRole("button", { name: "Fit page", exact: true }).click();
    await page.waitForTimeout(120);
    await setZoom(0.25);
    assert.equal(await zoomLabel(), "Zoom 25%");
    const camera25BeforeSelect = await camera();
    await selectTreeKeyboard(tree, workspaceTitleIndex);
    const selectedAt25 = await tree.locator('[role="treeitem"][aria-selected="true"]');
    assert.match((await selectedAt25.getAttribute("aria-label")) ?? "", /^Workspace Title, text$/);
    const workspaceTitleId = await selectedAt25.getAttribute("data-node-id");
    assert.equal(workspaceTitleId, workspaceTitleRow.id);
    let sync25 = await readSelectionSync(tree);
    assertSync(sync25, [workspaceTitleId], "25% initial selection");
    assert.equal(sync25.treeRows[0]?.level, workspaceTitleRow.level);
    assert.ok(sync25.inspectorText.includes("Selected Workspace Title (text)."), sync25.inspectorText);
    const bounds25BeforeFit = await selectionBounds();

    // Center the selected nested object, keep exactly 25% zoom, and capture proof.
    await page.getByRole("button", { name: "Fit selection", exact: true }).click();
    await page.waitForTimeout(100);
    await setZoom(0.25);
    assert.equal(await zoomLabel(), "Zoom 25%");
    const camera25AfterFit = await camera();
    sync25 = await readSelectionSync(tree);
    assertSync(sync25, [workspaceTitleId], "25% after centering");
    const bounds25 = await selectionBounds();
    const view25 = await canvas.boundingBox();
    const box25 = await canvas.locator("[data-selection-id]").first().boundingBox();
    assert.ok(view25 && box25, "25% selection box missing");
    assert.ok(
      box25.x >= view25.x && box25.x + box25.width <= view25.x + view25.width,
      "25% selection box is outside the canvas horizontally",
    );
    assert.ok(
      box25.y >= view25.y && box25.y + box25.height <= view25.y + view25.height,
      "25% selection box is outside the canvas vertically",
    );
    const shot25 = await shot(page, "01-nested-selection-25.png");
    setResult("m1-08-01-keyboard-25", {
      name: checkSpecs[0][1],
      status: "passed",
      actual: {
        zoomLabel: await zoomLabel(),
        cameraBeforeSelect: camera25BeforeSelect,
        cameraAfterFit: camera25AfterFit,
        keyboardMechanism: `LayerTree focus -> Home -> ArrowDown x${workspaceTitleIndex} -> Enter`,
        selectedRow: {
          id: workspaceTitleId,
          label: workspaceTitleRow.label,
          level: workspaceTitleRow.level,
          domId: sync25.treeRows[0]?.domId,
          activeDescendant: sync25.activeDescendant,
        },
        layersIds: sync25.treeRows.map((row) => row.id),
        canvasIds: sync25.canvasIds,
        inspectorIds: sync25.inspectorIds,
        inspectorText: sync25.inspectorText,
        selectionBoundsBeforeFit: bounds25BeforeFit.raw,
        selectionBoundsAfterFit: bounds25.raw,
        selectionBox: {
          x: Number(box25.x.toFixed(2)),
          y: Number(box25.y.toFixed(2)),
          width: Number(box25.width.toFixed(2)),
          height: Number(box25.height.toFixed(2)),
        },
        viewportBox: {
          x: Number(view25.x.toFixed(2)),
          y: Number(view25.y.toFixed(2)),
          width: Number(view25.width.toFixed(2)),
          height: Number(view25.height.toFixed(2)),
        },
      },
      evidence: [shot25],
      placeholders: [],
    });

    // --- M1-08.01 at 400%: keyboard-select nested objects after zooming to 400%. ---
    // Select nested MRR Value at 25%, center it via Fit selection, then zoom around the canvas center to 400%.
    await selectTreeKeyboard(tree, mrrValueIndex);
    const selectedMrrValue = await tree.locator('[role="treeitem"][aria-selected="true"]');
    assert.match((await selectedMrrValue.getAttribute("aria-label")) ?? "", /^MRR Value, text$/);
    const mrrValueId = await selectedMrrValue.getAttribute("data-node-id");
    assert.equal(mrrValueId, mrrValueRow.id);
    assertSync(await readSelectionSync(tree), [mrrValueId], "before 400% fit");
    await page.getByRole("button", { name: "Fit selection", exact: true }).click();
    await page.waitForTimeout(100);
    const cameraFitBeforeZoom400 = await camera();
    await setZoom(4.0);
    assert.equal(await zoomLabel(), "Zoom 400%");
    const camera400 = await camera();
    assertSync(await readSelectionSync(tree), [mrrValueId], "400% before keyboard reselect");

    // Genuine keyboard selection at 400%: ArrowUp -> Enter selects nested MRR Card (depth 3),
    // then ArrowDown -> Enter selects nested MRR Value (depth 4) again without moving the camera.
    await tree.focus();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(140);
    const selectedMrrCard = await tree.locator('[role="treeitem"][aria-selected="true"]');
    assert.match((await selectedMrrCard.getAttribute("aria-label")) ?? "", /^MRR Card, frame$/);
    const mrrCardId = await selectedMrrCard.getAttribute("data-node-id");
    assert.equal(mrrCardId, mrrCardRow.id);
    const sync400Card = await readSelectionSync(tree);
    assertSync(sync400Card, [mrrCardId], "400% keyboard MRR Card");
    assert.equal(sync400Card.treeRows[0]?.level, mrrCardRow.level);
    assert.ok(sync400Card.inspectorText.includes("Selected MRR Card (frame)."), sync400Card.inspectorText);

    await tree.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(140);
    const selected400 = await tree.locator('[role="treeitem"][aria-selected="true"]');
    assert.match((await selected400.getAttribute("aria-label")) ?? "", /^MRR Value, text$/);
    const selected400Id = await selected400.getAttribute("data-node-id");
    assert.equal(selected400Id, mrrValueId);
    const sync400 = await readSelectionSync(tree);
    assertSync(sync400, [mrrValueId], "400% keyboard MRR Value");
    assert.equal(sync400.treeRows[0]?.level, mrrValueRow.level);
    assert.ok(sync400.inspectorText.includes("Selected MRR Value (text)."), sync400.inspectorText);
    assert.equal(await zoomLabel(), "Zoom 400%");
    const camera400After = await camera();
    assert.deepEqual(camera400After, camera400, "keyboard selection moved the 400% camera");
    const bounds400 = await selectionBounds();
    const view400 = await canvas.boundingBox();
    const box400 = await canvas.locator("[data-selection-id]").first().boundingBox();
    assert.ok(view400 && box400, "400% selection box missing");
    assert.ok(
      box400.x + box400.width > view400.x + 100 &&
        box400.x < view400.x + view400.width - 100 &&
        box400.y >= view400.y - 1 &&
        box400.y + box400.height <= view400.y + view400.height + 1,
      `400% selection box is not visible in the viewport: box=${JSON.stringify(box400)} view=${JSON.stringify(view400)} camera=${JSON.stringify(camera400)}`,
    );
    const shot400 = await shot(page, "02-nested-selection-400.png");
    setResult("m1-08-01-keyboard-400", {
      name: checkSpecs[1][1],
      status: "passed",
      actual: {
        zoomLabel: await zoomLabel(),
        cameraFitBeforeZoom: cameraFitBeforeZoom400,
        cameraAt400: camera400,
        cameraAfterKeyboardSelection: camera400After,
        keyboardMechanism:
          "LayerTree focus -> ArrowUp -> Enter (MRR Card) -> ArrowDown -> Enter (MRR Value) at 400%",
        intermediateMrrCardSelection: {
          id: mrrCardId,
          label: sync400Card.treeRows[0]?.label,
          level: sync400Card.treeRows[0]?.level,
          domId: sync400Card.treeRows[0]?.domId,
          activeDescendant: sync400Card.activeDescendant,
          layersIds: sync400Card.treeRows.map((row) => row.id),
          canvasIds: sync400Card.canvasIds,
          inspectorIds: sync400Card.inspectorIds,
        },
        finalMrrValueSelection: {
          id: mrrValueId,
          label: sync400.treeRows[0]?.label,
          level: sync400.treeRows[0]?.level,
          domId: sync400.treeRows[0]?.domId,
          activeDescendant: sync400.activeDescendant,
          layersIds: sync400.treeRows.map((row) => row.id),
          canvasIds: sync400.canvasIds,
          inspectorIds: sync400.inspectorIds,
          inspectorText: sync400.inspectorText,
        },
        selectionBounds: bounds400.raw,
        selectionBox: {
          x: Number(box400.x.toFixed(2)),
          y: Number(box400.y.toFixed(2)),
          width: Number(box400.width.toFixed(2)),
          height: Number(box400.height.toFixed(2)),
        },
        viewportBox: {
          x: Number(view400.x.toFixed(2)),
          y: Number(view400.y.toFixed(2)),
          width: Number(view400.width.toFixed(2)),
          height: Number(view400.height.toFixed(2)),
        },
      },
      evidence: [shot400],
      placeholders: [],
    });

    // --- M1-08.02: marquee, Shift add/remove, Fit selection, locked drag, active page isolation. ---
    await page.getByRole("button", { name: "Fit page", exact: true }).click();
    await page.waitForTimeout(120);
    const revisionBeforeRects = await revision(page);
    await page.getByRole("button", { name: "Prostokąt (R)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Created rectangle at revision/).waitFor({ timeout: 10000 });
    await page.waitForTimeout(160);
    const revisionAfterFirstRect = await revision(page);
    assert.ok(revisionAfterFirstRect > revisionBeforeRects);
    await page.getByRole("button", { name: "Prostokąt (R)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await waitRevisionAbove(page, revisionAfterFirstRect);
    await tree.getByRole("treeitem", { name: /Prostokąt 2, rect/ }).waitFor();
    await page.getByRole("button", { name: "Select (V)", exact: true }).click();
    await page.getByRole("button", { name: "Fit page", exact: true }).click();
    await page.waitForTimeout(150);

    const rect1Id = await selectTreeRow(tree, /Prostokąt 1, rect/);
    const g1 = await selectionBounds();
    assertSync(await readSelectionSync(tree), [rect1Id], "rect 1 selected");
    const rect2Id = await selectTreeRow(tree, /Prostokąt 2, rect/);
    const g2 = await selectionBounds();
    assertSync(await readSelectionSync(tree), [rect2Id], "rect 2 selected");
    assert.ok(rect1Id !== rect2Id && g2.x > g1.x, "second rect was not created as a separate root");
    const revisionAfterRects = await revision(page);

    // Clear selection with a real click on empty canvas space.
    await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
    await page.waitForTimeout(80);
    const emptyPoint = await clientOfWorld(g1.x - 20, g1.y - 20);
    const emptyHit = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return { tag: el?.tagName ?? null, cls: typeof el?.className === "string" ? el.className : null };
      },
      emptyPoint,
    );
    assert.equal(emptyHit.cls, "lh-canvas-view", `empty point did not hit canvas: ${JSON.stringify(emptyHit)}`);
    await page.mouse.click(emptyPoint.x, emptyPoint.y);
    await page.waitForTimeout(120);
    const clearedSync = await readSelectionSync(tree);
    assertSync(clearedSync, [], "after empty click");
    assert.equal(clearedSync.inspectorIdsRaw, "");
    assert.ok(clearedSync.inspectorText.includes("Brak zaznaczenia."), clearedSync.inspectorText);

    // Marquee around both root rects, starting from empty space outside both.
    const m0 = await clientOfWorld(g1.x - 20, g1.y - 20);
    const m1 = await clientOfWorld(g2.x + g2.width + 20, g1.y + g1.height + 20);
    const viewAtMarquee = await canvas.boundingBox();
    assert.ok(viewAtMarquee, "canvas view missing before marquee");
    assert.ok(
      m0.x >= viewAtMarquee.x &&
        m0.x <= viewAtMarquee.x + viewAtMarquee.width &&
        m0.y >= viewAtMarquee.y &&
        m0.y <= viewAtMarquee.y + viewAtMarquee.height &&
        m1.x >= viewAtMarquee.x &&
        m1.x <= viewAtMarquee.x + viewAtMarquee.width &&
        m1.y >= viewAtMarquee.y &&
        m1.y <= viewAtMarquee.y + viewAtMarquee.height,
      "marquee points are outside the visible canvas",
    );
    await page.mouse.move(m0.x, m0.y);
    await page.mouse.down();
    await page.mouse.move((m0.x + m1.x) / 2, (m0.y + m1.y) / 2, { steps: 4 });
    await page.mouse.move(m1.x, m1.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length === 2,
    );
    await page.waitForTimeout(140);
    const marqueeSync = await readSelectionSync(tree);
    const marqueeIds = [rect1Id, rect2Id];
    assertSync(marqueeSync, marqueeIds, "marquee");
    assert.equal(marqueeSync.treeRows.length, 2);
    assert.ok(marqueeSync.inspectorText.includes("2 warstw zaznaczonych."), marqueeSync.inspectorText);
    const marqueeStatus = String(await page.locator(".lh-canvas-status").textContent()).trim();
    assert.match(marqueeStatus, /Selected 2 layers\./);
    const shotMarquee = await shot(page, "03-marquee-two-selected.png");

    // Fit selection on the two selected rects.
    const cameraBeforeFitSelection = await camera();
    const zoomBeforeFitSelection = await zoomLabel();
    await page.getByRole("button", { name: "Fit selection", exact: true }).click();
    await page.waitForTimeout(150);
    const cameraAfterFitSelection = await camera();
    const zoomAfterFitSelection = await zoomLabel();
    assert.notEqual(
      `${cameraBeforeFitSelection.raw}|${zoomBeforeFitSelection}`,
      `${cameraAfterFitSelection.raw}|${zoomAfterFitSelection}`,
      "Fit selection did not change the camera",
    );
    const fitSync = await readSelectionSync(tree);
    assertSync(fitSync, marqueeIds, "fit selection");
    const fitMargins = await canvas.evaluate((view) => {
      const viewRect = view.getBoundingClientRect();
      const boxes = [...view.querySelectorAll("[data-selection-id]")].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute("data-selection-id"),
          left: Number(r.left.toFixed(2)),
          top: Number(r.top.toFixed(2)),
          right: Number(r.right.toFixed(2)),
          bottom: Number(r.bottom.toFixed(2)),
          width: Number(r.width.toFixed(2)),
          height: Number(r.height.toFixed(2)),
        };
      });
      return {
        view: {
          left: Number(viewRect.left.toFixed(2)),
          top: Number(viewRect.top.toFixed(2)),
          right: Number(viewRect.right.toFixed(2)),
          bottom: Number(viewRect.bottom.toFixed(2)),
          width: Number(viewRect.width.toFixed(2)),
          height: Number(viewRect.height.toFixed(2)),
        },
        boxes,
        minLeftMargin: Number(Math.min(...boxes.map((b) => b.left - viewRect.left)).toFixed(2)),
        minTopMargin: Number(Math.min(...boxes.map((b) => b.top - viewRect.top)).toFixed(2)),
        minRightMargin: Number(Math.min(...boxes.map((b) => viewRect.right - b.right)).toFixed(2)),
        minBottomMargin: Number(Math.min(...boxes.map((b) => viewRect.bottom - b.bottom)).toFixed(2)),
      };
    });
    assert.equal(fitMargins.boxes.length, 2);
    for (const margin of [
      fitMargins.minLeftMargin,
      fitMargins.minTopMargin,
      fitMargins.minRightMargin,
      fitMargins.minBottomMargin,
    ]) {
      assert.ok(margin >= 20, `Fit selection margin too small: ${JSON.stringify(fitMargins)}`);
    }
    const shotFit = await shot(page, "04-fit-selection.png");
    setResult("m1-08-02-fit-selection", {
      name: checkSpecs[3][1],
      status: "passed",
      actual: {
        selectedIds: marqueeIds,
        zoomBefore: zoomBeforeFitSelection,
        zoomAfter: zoomAfterFitSelection,
        cameraBefore: cameraBeforeFitSelection,
        cameraAfter: cameraAfterFitSelection,
        margins: fitMargins,
        layersIds: fitSync.treeRows.map((row) => row.id),
        canvasIds: fitSync.canvasIds,
        inspectorIds: fitSync.inspectorIds,
        inspectorText: fitSync.inspectorText,
      },
      evidence: [shotFit],
      placeholders: [],
    });

    // Shift add and Shift remove using real mouse clicks at the rect centers.
    const c1 = await clientOfWorld(g1.x + g1.width / 2, g1.y + g1.height / 2);
    const c2 = await clientOfWorld(g2.x + g2.width / 2, g2.y + g2.height / 2);
    for (const point of [c1, c2]) {
      const hit = await page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return { tag: el?.tagName ?? null, cls: typeof el?.className === "string" ? el.className : null };
        },
        point,
      );
      assert.equal(hit.cls, "lh-canvas-view", `rect center did not hit canvas: ${JSON.stringify(hit)}`);
    }
    await page.mouse.click(c1.x, c1.y);
    await page.waitForFunction(
      (expected) =>
        document.querySelector('aside[aria-label="Inspector"] [data-selection-id]')?.getAttribute("data-selection-id") ===
        expected,
      rect1Id,
    );
    await page.waitForTimeout(120);
    const clickRect1Sync = await readSelectionSync(tree);
    assertSync(clickRect1Sync, [rect1Id], "plain click rect 1");

    await page.keyboard.down("Shift");
    await page.mouse.click(c2.x, c2.y);
    await page.keyboard.up("Shift");
    await page.waitForFunction(
      () => document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length === 2,
    );
    await page.waitForTimeout(120);
    const shiftAddSync = await readSelectionSync(tree);
    assertSync(shiftAddSync, [rect1Id, rect2Id], "Shift add rect 2");
    assert.ok(shiftAddSync.inspectorText.includes("2 warstw zaznaczonych."), shiftAddSync.inspectorText);
    const shotShiftAdd = await shot(page, "05-shift-add.png");

    await page.keyboard.down("Shift");
    await page.mouse.click(c1.x, c1.y);
    await page.keyboard.up("Shift");
    await page.waitForFunction(
      (expected) =>
        document.querySelector('aside[aria-label="Inspector"] [data-selection-id]')?.getAttribute("data-selection-id") ===
        expected,
      rect2Id,
    );
    await page.waitForTimeout(140);
    const shiftRemoveSync = await readSelectionSync(tree);
    assertSync(shiftRemoveSync, [rect2Id], "Shift remove rect 1");
    assert.ok(
      shiftRemoveSync.inspectorText.includes("Selected Prostokąt 2 (rect)."),
      shiftRemoveSync.inspectorText,
    );
    setResult("m1-08-02-marquee-shift", {
      name: checkSpecs[2][1],
      status: "passed",
      actual: {
        rects: {
          rect1: { id: rect1Id, bounds: g1 },
          rect2: { id: rect2Id, bounds: g2 },
          revisionBeforeCreate: revisionBeforeRects,
          revisionAfterCreate: revisionAfterRects,
        },
        emptyClick: { point: emptyPoint, hit: emptyHit, sync: clearedSync },
        marquee: {
          from: m0,
          to: m1,
          status: marqueeStatus,
          layersIds: marqueeSync.treeRows.map((row) => row.id),
          canvasIds: marqueeSync.canvasIds,
          inspectorIds: marqueeSync.inspectorIds,
          inspectorText: marqueeSync.inspectorText,
        },
        shiftAdd: {
          clicked: c2,
          layersIds: shiftAddSync.treeRows.map((row) => row.id),
          canvasIds: shiftAddSync.canvasIds,
          inspectorIds: shiftAddSync.inspectorIds,
          inspectorText: shiftAddSync.inspectorText,
        },
        shiftRemove: {
          clicked: c1,
          layersIds: shiftRemoveSync.treeRows.map((row) => row.id),
          canvasIds: shiftRemoveSync.canvasIds,
          inspectorIds: shiftRemoveSync.inspectorIds,
          inspectorText: shiftRemoveSync.inspectorText,
        },
      },
      evidence: [shotMarquee, shotShiftAdd],
      placeholders: [],
    });

    // Locked item stays immobile during a real drag.
    await selectTreeRow(tree, /Prostokąt 1, rect/);
    await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
    await page.waitForTimeout(100);
    const lockedSyncBefore = await readSelectionSync(tree);
    assertSync(lockedSyncBefore, [rect1Id], "before locking rect 1");
    const lockedBoundsBefore = await selectionBounds();
    const revisionBeforeLock = await revision(page);
    await page.getByLabel("Zablokowana", { exact: true }).click();
    const revisionAfterLock = await waitRevisionAbove(page, revisionBeforeLock);
    await page.waitForTimeout(120);
    assert.equal(await page.getByLabel("Zablokowana", { exact: true }).isDisabled(), true);
    const lockedRow = tree.getByRole("treeitem", { name: /Prostokąt 1, rect, locked/ });
    await lockedRow.waitFor();
    const lockedLayerLabel = await lockedRow.getAttribute("aria-label");
    const lockedBoxInteractive = await canvas
      .locator("[data-selection-id]")
      .first()
      .evaluate((el) => el.classList.contains("lh-canvas-selection--interactive"));
    assert.equal(lockedBoxInteractive, false, "locked selection box is still interactive");

    await canvas.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
    await page.waitForTimeout(100);
    const lockedCamera = await camera();
    const lockedCenter = await clientOfWorld(g1.x + g1.width / 2, g1.y + g1.height / 2);
    const lockedHit = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return { tag: el?.tagName ?? null, cls: typeof el?.className === "string" ? el.className : null };
      },
      lockedCenter,
    );
    assert.equal(lockedHit.cls, "lh-canvas-view", `locked rect center did not hit canvas: ${JSON.stringify(lockedHit)}`);
    const revisionBeforeDrag = await revision(page);
    await page.mouse.move(lockedCenter.x, lockedCenter.y);
    await page.mouse.down();
    await page.mouse.move(lockedCenter.x + 18, lockedCenter.y + 10, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(160);
    const revisionAfterDrag = await revision(page);
    assert.equal(revisionAfterDrag, revisionBeforeDrag, "dragging a locked item changed the revision");
    const lockedDragSync = await readSelectionSync(tree);
    assertSync(lockedDragSync, [], "after locked drag");
    assert.equal(lockedDragSync.inspectorIdsRaw, "");
    const lockedDragStatus = String(await page.locator(".lh-canvas-status").textContent()).trim();
    assert.match(lockedDragStatus, /Selection cleared\./);
    const lockedBoxCount = await canvas.locator("[data-selection-id]").count();
    assert.equal(lockedBoxCount, 0);
    const shotLocked = await shot(page, "06-locked-drag.png");

    // Undo the lock and verify the locked rect bounds never changed.
    await page.evaluate(() => window.scrollTo(0, 0));
    const undoButton = page.getByRole("button", { name: "Cofnij", exact: true });
    await undoButton.scrollIntoViewIfNeeded();
    assert.equal(await undoButton.isDisabled(), false, "Cofnij button is disabled after lock command");
    await undoButton.click();
    const revisionAfterUndo = await waitRevisionAbove(page, revisionAfterDrag);
    await page.waitForTimeout(140);
    const unlockedId = await selectTreeRow(tree, /Prostokąt 1, rect/);
    assert.equal(unlockedId, rect1Id);
    const lockedBoundsAfterUndo = await selectionBounds();
    assert.equal(lockedBoundsAfterUndo.raw, lockedBoundsBefore.raw, "locked rect moved after drag/undo");
    assert.equal(await page.getByLabel("Zablokowana", { exact: true }).isDisabled(), false);
    const unlockedSync = await readSelectionSync(tree);
    assertSync(unlockedSync, [rect1Id], "after undo lock");
    setResult("m1-08-02-locked-drag", {
      name: checkSpecs[4][1],
      status: "passed",
      actual: {
        rectId: rect1Id,
        lockedLayerLabel,
        revisionBeforeLock,
        revisionAfterLock,
        revisionBeforeDrag,
        revisionAfterDrag,
        revisionAfterUndo,
        drag: {
          from: lockedCenter,
          delta: { x: 18, y: 10 },
          camera: lockedCamera,
          hit: lockedHit,
          status: lockedDragStatus,
          selectionBoxesAfterDrag: lockedBoxCount,
          layersIdsAfterDrag: lockedDragSync.treeRows.map((row) => row.id),
          canvasIdsAfterDrag: lockedDragSync.canvasIds,
          inspectorIdsAfterDrag: lockedDragSync.inspectorIds,
          inspectorTextAfterDrag: lockedDragSync.inspectorText,
        },
        boundsBeforeLock: lockedBoundsBefore,
        boundsAfterUndo: lockedBoundsAfterUndo,
        boundsUnchanged: lockedBoundsAfterUndo.raw === lockedBoundsBefore.raw,
        checkboxDisabledWhileLocked: true,
        selectionBoxInteractiveWhileLocked: lockedBoxInteractive,
      },
      evidence: [shotLocked],
      placeholders: [],
    });

    // Active page isolation: select nested Workspace Title on overview, add a page, create a frame there, switch back.
    await tree.focus();
    await page.keyboard.press("Home");
    for (let i = 0; i < workspaceTitleIndex; i += 1) {
      await page.keyboard.press("ArrowDown");
    }
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      (expected) =>
        document.querySelector('aside[aria-label="Inspector"] [data-selection-id]')?.getAttribute("data-selection-id") ===
        expected,
      workspaceTitleId,
    );
    await page.waitForTimeout(140);
    const overviewSelectionBeforeSwitch = await readSelectionSync(tree);
    assertSync(overviewSelectionBeforeSwitch, [workspaceTitleId], "overview before page switch");
    const overviewIds = await page
      .locator('[role="treeitem"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-node-id")));
    assert.ok(overviewIds.includes(workspaceTitleId) && overviewIds.includes(rect1Id));

    await page.getByRole("button", { name: "Nowa strona", exact: true }).click();
    await page.waitForFunction((overview) => location.pathname !== overview, overviewPath);
    await page.waitForTimeout(250);
    const page2Path = new URL(page.url()).pathname;
    assert.match(page2Path, /^\/p\/[^/]+\/design\/[^/]+$/);
    assert.notEqual(page2Path, overviewPath);
    const page2Id = page2Path.split("/")[4];
    assert.ok(page2Id);
    const layersAside = page.locator('aside[aria-label="Layers"]');
    await layersAside.getByText("No layers on this page.", { exact: true }).waitFor();
    const page2EmptyTreeCount = await page.getByRole("tree", { name: "Layers" }).count();
    assert.equal(page2EmptyTreeCount, 0);
    const page2EmptyLayersText = (await layersAside.innerText()).replace(/\s+/g, " ").trim();
    assert.equal(page2EmptyLayersText, "Layers Library Layers No layers on this page.");
    const page2EmptySync = await readSelectionSync(null);
    assertSync(page2EmptySync, [], "page 2 empty");
    assert.ok(page2EmptySync.inspectorText.includes("Brak zaznaczenia."), page2EmptySync.inspectorText);
    const pageTabLabels = await page
      .getByRole("button", { name: /^Strona / })
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    const overviewTabLabel = pageTabLabels.find((label) => /Overviews? Dashboard/.test(label ?? ""));
    const page2TabLabel = pageTabLabels.find((label) => label !== overviewTabLabel && /Page 1/.test(label ?? ""));
    assert.ok(overviewTabLabel && page2TabLabel, `missing page tabs: ${JSON.stringify(pageTabLabels)}`);
    const shotPage2Empty = await shot(page, "07-page2-empty.png");

    // Create Frame 1 on page 2 and verify its ID does not belong to page 1.
    const revisionBeforePage2Frame = await revision(page);
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await waitRevisionAbove(page, revisionBeforePage2Frame);
    const page2Tree = page.getByRole("tree", { name: "Layers" }).first();
    await page2Tree.getByRole("treeitem", { name: /Frame 1, frame/ }).waitFor();
    await page.getByRole("button", { name: "Select (V)", exact: true }).click();
    await page.waitForTimeout(160);
    const page2FrameRows = await page2Tree
      .getByRole("treeitem")
      .evaluateAll((els) =>
        els.map((el) => ({
          id: el.getAttribute("data-node-id"),
          label: el.getAttribute("aria-label"),
        })),
      );
    assert.equal(page2FrameRows.length, 1);
    const frame2Id = page2FrameRows[0].id;
    assert.ok(frame2Id && !overviewIds.includes(frame2Id) && frame2Id !== workspaceTitleId);
    const page2FrameSync = await readSelectionSync(page2Tree);
    assertSync(page2FrameSync, [frame2Id], "page 2 frame");
    assert.equal(page2FrameSync.treeRows[0]?.label, "Frame 1, frame");
    assert.ok(page2FrameSync.inspectorText.includes("Selected Frame 1 (frame)."), page2FrameSync.inspectorText);
    const shotPage2Frame = await shot(page, "08-page2-frame.png");

    // Switch back to overview: page 1 has its own nodes, frame from page 2 is absent, selection resets.
    await page.getByRole("button", { name: overviewTabLabel, exact: true }).click();
    await page.waitForFunction((page2) => location.pathname !== page2, page2Path);
    const backOverviewPath = new URL(page.url()).pathname;
    assert.match(backOverviewPath, /^\/p\/[^/]+\/design\/[^/]+$/);
    tree = page.getByRole("tree", { name: "Layers" }).first();
    await tree.getByRole("treeitem", { name: /Workspace Title, text/ }).waitFor();
    await page.waitForTimeout(180);
    const backOverviewIds = await tree
      .getByRole("treeitem")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-node-id")));
    assert.deepEqual(normalized(backOverviewIds), normalized(overviewIds));
    assert.ok(!backOverviewIds.includes(frame2Id));
    const backOverviewSync = await readSelectionSync(tree);
    assertSync(backOverviewSync, [], "back to overview");
    assert.ok(backOverviewSync.inspectorText.includes("Brak zaznaczenia."), backOverviewSync.inspectorText);
    const shotBackOverview = await shot(page, "09-back-overview.png");

    // Re-enter page 2: only Frame 1 remains, overview nodes are absent, selection resets.
    await page.getByRole("button", { name: page2TabLabel, exact: true }).click();
    await page.waitForFunction((expected) => location.pathname === expected, page2Path);
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const page2TreeAgain = page.getByRole("tree", { name: "Layers" }).first();
    await page2TreeAgain.getByRole("treeitem", { name: /Frame 1, frame/ }).waitFor();
    await page.waitForTimeout(180);
    const page2ReenterIds = await page2TreeAgain
      .getByRole("treeitem")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-node-id")));
    assert.deepEqual(page2ReenterIds, [frame2Id]);
    const page2ReenterSync = await readSelectionSync(page2TreeAgain);
    assertSync(page2ReenterSync, [], "re-enter page 2");
    assert.ok(page2ReenterSync.inspectorText.includes("Brak zaznaczenia."), page2ReenterSync.inspectorText);
    setResult("m1-08-02-page-isolation", {
      name: checkSpecs[5][1],
      status: "passed",
      actual: {
        overviewPath,
        page2Path,
        page2Id,
        pageTabs: pageTabLabels,
        overviewSelectionBeforeSwitch: {
          layersIds: overviewSelectionBeforeSwitch.treeRows.map((row) => row.id),
          canvasIds: overviewSelectionBeforeSwitch.canvasIds,
          inspectorIds: overviewSelectionBeforeSwitch.inspectorIds,
          inspectorText: overviewSelectionBeforeSwitch.inspectorText,
        },
        page2Empty: {
          layersText: page2EmptyLayersText,
          treeRoleCount: page2EmptyTreeCount,
          layersIds: page2EmptySync.treeRows.map((row) => row.id),
          canvasIds: page2EmptySync.canvasIds,
          inspectorIds: page2EmptySync.inspectorIds,
          inspectorText: page2EmptySync.inspectorText,
        },
        page2Frame: {
          id: frame2Id,
          layersIds: page2FrameSync.treeRows.map((row) => row.id),
          canvasIds: page2FrameSync.canvasIds,
          inspectorIds: page2FrameSync.inspectorIds,
          inspectorText: page2FrameSync.inspectorText,
          revisionBeforeCreate: revisionBeforePage2Frame,
        },
        backToOverview: {
          path: backOverviewPath,
          initialAliasPath: overviewPath,
          overviewNodeIds: backOverviewIds,
          frame2PresentOnPage1: backOverviewIds.includes(frame2Id),
          layersIds: backOverviewSync.treeRows.map((row) => row.id),
          canvasIds: backOverviewSync.canvasIds,
          inspectorIds: backOverviewSync.inspectorIds,
          inspectorText: backOverviewSync.inspectorText,
        },
        reenterPage2: {
          path: page2Path,
          nodeIds: page2ReenterIds,
          overviewNodePresentOnPage2: page2ReenterIds.some((id) => overviewIds.includes(id)),
          layersIds: page2ReenterSync.treeRows.map((row) => row.id),
          canvasIds: page2ReenterSync.canvasIds,
          inspectorIds: page2ReenterSync.inspectorIds,
          inspectorText: page2ReenterSync.inspectorText,
        },
      },
      evidence: [shotPage2Empty, shotPage2Frame, shotBackOverview],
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
console.log("M1-08 follow-up walkthrough passed");
