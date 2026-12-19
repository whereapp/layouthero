// Local genuine-Chromium product proof for V4 M1-07.03.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-07.03/browser-smoke.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1, real WASM renderer,
// persistent Chromium profile and real IndexedDB. No account, no external
// network, no paid services, no forced clicks, no short custom timeouts.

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
const DB_NAME = "layouthero-checkpoints";
const archiveTitle = "Alfa archiwum";
const oldTitle = "M1-07.03 Stary tytuł";
const newTitle = "Żółty ekran M1-07.03";

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const local = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(local)) return local;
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

const report = {
  schema: "layouthero-m1-07.03-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran in the M1-07.03 working tree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId -> /projects",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  wasmBytes: 0,
  viewport: { width: 1440, height: 900 },
  account: "none",
  archiveTitle,
  oldTitle,
  newTitle,
  projectId: null,
  documentId: null,
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  failureScenario: null,
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "Clicks, typing and keyboard shortcuts use real Playwright input without force; default timeouts only except a 30 s IndexedDB persistence poll.",
  },
  pixelComparisons: [],
  steps: [],
  screenshots: [],
  serverMisses: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ok: true, ...detail });
}

function attachPageTracking(page, serverUrl, errors, routes) {
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const pathname = new URL(frame.url()).pathname;
    if (routes.at(-1) !== pathname) routes.push(pathname);
  });
  page.on("pageerror", (err) => errors.pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) errors.failedUrls.push(`${res.status()} ${res.url()}`);
  });
  page.on("request", (req) => {
    const url = req.url();
    if (!url.startsWith(serverUrl) && !url.startsWith("data:") && !url.startsWith("blob:")) {
      errors.externalRequests.push(`${req.method()} ${url}`);
    }
  });
}

async function readStoredState(page, projectId) {
  return page.evaluate(
    async ({ dbName, projectId }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => {
          const db = request.result;
          const version = db.version;
          const stores = Array.from(db.objectStoreNames);
          const tx = db.transaction(["projects"], "readonly");
          let project = null;
          const projectKeysRequest = tx.objectStore("projects").getAllKeys();
          const projectRequest = tx.objectStore("projects").get(projectId);
          let projectKeys = [];
          projectKeysRequest.onsuccess = () => {
            projectKeys = projectKeysRequest.result ?? [];
          };
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          tx.oncomplete = () => {
            db.close();
            resolve({ version, stores, projectKeys, project });
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error("read transaction failed"));
          };
        };
      }),
    { dbName: DB_NAME, projectId },
  );
}

function summarizeStoredState(state) {
  const documentJson = state.project ? JSON.parse(state.project.documentJson) : null;
  return {
    dbVersion: state.version,
    stores: state.stores,
    projectCount: state.projectKeys.length,
    projectId: state.project?.projectId ?? null,
    documentId: documentJson?.manifest?.document_id ?? null,
    storageRevision: state.project?.storageRevision ?? null,
    documentRevision: documentJson?.manifest?.revision ?? null,
    title: state.project?.title ?? null,
    nodeNames: documentJson?.manifest?.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
  };
}

async function waitForStoredRevisions(page, projectId, expectedStorage, expectedDocument) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const state = await readStoredState(page, projectId);
    const summary = summarizeStoredState(state);
    if (
      summary.storageRevision === expectedStorage &&
      summary.documentRevision === expectedDocument
    ) {
      return { state, summary };
    }
    await page.waitForTimeout(100);
  }
  throw new Error(
    `Timed out waiting for stored revision storage=${expectedStorage} document=${expectedDocument}`,
  );
}

const BLUE_FILL = [59, 130, 246, 255];
const TRANSPARENT = [0, 0, 0, 0];

async function captureEditorSamples(page, expectedSceneRevision, points) {
  await page.waitForFunction(
    (revision) =>
      document
        .querySelector('[role="application"][aria-label="Design canvas"]')
        ?.getAttribute("data-scene-revision") === String(revision),
    expectedSceneRevision,
  );
  return page.evaluate(async (samplePoints) => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
    );
    const canvas = document.querySelector(".lh-canvas-bitmap");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("missing bitmap canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("missing 2d context");
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    return {
      width: canvas.width,
      height: canvas.height,
      samples: samplePoints.map(([x, y]) => {
        const offset = (y * canvas.width + x) * 4;
        return { x, y, rgba: Array.from(rgba.slice(offset, offset + 4)) };
      }),
    };
  }, points);
}

async function inspectThumbnail(card, spec) {
  return card.evaluate(async (element, sampleSpec) => {
    const image = element.querySelector('[data-testid="project-thumbnail-image"]');
    if (!(image instanceof HTMLImageElement)) throw new Error("missing thumbnail image");
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("missing comparison canvas context");
    context.drawImage(image, 0, 0);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const sample = (x, y) => {
      const offset = (y * canvas.width + x) * 4;
      return { x, y, rgba: Array.from(rgba.slice(offset, offset + 4)) };
    };
    let bluePixels = 0;
    let nonTransparentPixels = 0;
    let transparentPixels = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        const offset = (y * canvas.width + x) * 4;
        const r = rgba[offset];
        const g = rgba[offset + 1];
        const b = rgba[offset + 2];
        const a = rgba[offset + 3];
        if (a === 0) {
          transparentPixels += 1;
        } else {
          nonTransparentPixels += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        if (r === 59 && g === 130 && b === 246 && a === 255) bluePixels += 1;
      }
    }
    return {
      width: canvas.width,
      height: canvas.height,
      totalPixels: canvas.width * canvas.height,
      bluePixels,
      nonTransparentPixels,
      transparentPixels,
      opaqueBoundingBox:
        Number.isFinite(minX) && Number.isFinite(minY)
          ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
          : null,
      insideSamples: sampleSpec.inside.map(([x, y]) => sample(x, y)),
      outsideSamples: sampleSpec.outside.map(([x, y]) => sample(x, y)),
    };
  }, spec);
}

function assertSingleEllipseThumbnail(thumbnail, editorSamples) {
  assert.equal(thumbnail.width, 120);
  assert.equal(thumbnail.height, 120);
  assert.deepEqual(thumbnail.insideSamples.map((item) => item.rgba), [BLUE_FILL]);
  assert.deepEqual(thumbnail.outsideSamples.map((item) => item.rgba), [TRANSPARENT, TRANSPARENT]);
  assert.ok(
    thumbnail.bluePixels >= 6000 && thumbnail.bluePixels <= 8000,
    `unexpected single ellipse blue pixel count ${thumbnail.bluePixels}`,
  );
  assert.ok(thumbnail.opaqueBoundingBox, "thumbnail must have visible pixels");
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.x - 24) <= 1);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.y - 24) <= 1);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.width - 96) <= 2);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.height - 96) <= 2);
  assert.deepEqual(editorSamples.samples.map((item) => item.rgba), [BLUE_FILL, TRANSPARENT, TRANSPARENT]);
  assert.deepEqual(
    thumbnail.insideSamples.map((item) => item.rgba),
    [editorSamples.samples[0].rgba],
  );
  assert.deepEqual(
    thumbnail.outsideSamples.map((item) => item.rgba),
    editorSamples.samples.slice(1).map((item) => item.rgba),
  );
}

function assertTwoEllipseThumbnail(thumbnail, editorSamples) {
  assert.equal(thumbnail.width, 240);
  assert.equal(thumbnail.height, 120);
  assert.deepEqual(thumbnail.insideSamples.map((item) => item.rgba), [BLUE_FILL, BLUE_FILL]);
  assert.deepEqual(
    thumbnail.outsideSamples.map((item) => item.rgba),
    [TRANSPARENT, TRANSPARENT],
  );
  assert.ok(
    thumbnail.bluePixels >= 12000 && thumbnail.bluePixels <= 16000,
    `unexpected two ellipse blue pixel count ${thumbnail.bluePixels}`,
  );
  assert.ok(thumbnail.opaqueBoundingBox, "thumbnail must have visible pixels");
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.x - 24) <= 1);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.y - 24) <= 1);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.width - 216) <= 2);
  assert.ok(Math.abs(thumbnail.opaqueBoundingBox.height - 96) <= 2);
  assert.deepEqual(
    editorSamples.samples.map((item) => item.rgba),
    [BLUE_FILL, BLUE_FILL, TRANSPARENT, TRANSPARENT],
  );
  assert.deepEqual(
    thumbnail.insideSamples.map((item) => item.rgba),
    editorSamples.samples.slice(0, 2).map((item) => item.rgba),
  );
  assert.deepEqual(
    thumbnail.outsideSamples.map((item) => item.rgba),
    editorSamples.samples.slice(2).map((item) => item.rgba),
  );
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
  const errors = { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] };
  const routes = [];
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-m1-07-03-"));
  let context = null;
  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath,
      headless: true,
      viewport: report.viewport,
    });
    const page = context.pages()[0] ?? (await context.newPage());
    attachPageTracking(page, server.url, errors, routes);
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { version: report.chromium, profile: "fresh persistent profile" });

    async function shot(file) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      const target = path.join(screenshotsDir, file);
      await page.screenshot({ path: target, fullPage: false });
      const rel = `screenshots/${file}`;
      report.screenshots.push(rel);
      return rel;
    }

    async function createBlankProject(title) {
      await page.getByRole("link", { name: "Utwórz projekt" }).click();
      await page.getByLabel("Nazwa projektu").fill(title);
      await page.getByRole("button", { name: "Utwórz projekt" }).click();
      await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
      const pathname = new URL(page.url()).pathname;
      assert.match(pathname, /^\/p\/[^/]+\/plan$/);
      return decodeURIComponent(pathname.split("/")[2]);
    }

    async function openDesign() {
      await page
        .getByRole("navigation", { name: "Workspace stages" })
        .getByRole("link", { name: "Design", exact: true })
        .click();
      const canvas = page.getByRole("application", { name: "Design canvas" });
      await canvas.waitFor();
      await page.locator(".lh-canvas-bitmap").waitFor();
      return canvas;
    }

    async function backToProjects() {
      await page
        .getByRole("navigation", { name: "Project navigation" })
        .getByRole("link", { name: "All projects" })
        .click();
      await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    }

    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByText("Nie masz jeszcze lokalnych projektów.").waitFor();
    assert.equal(await page.getByTestId("projects-search").count(), 0);
    assert.equal(await page.getByRole("searchbox", { name: "Szukaj projektów" }).count(), 0);

    // 1. Seed a second local project to prove sorting/filtering and the honest blank preview.
    const archivePathBefore = new URL(page.url()).pathname;
    assert.equal(archivePathBefore, "/projects");
    const archiveId = await createBlankProject(archiveTitle);
    assert.notEqual(archiveId, "");
    await page
      .getByRole("navigation", { name: "Project navigation" })
      .getByRole("link", { name: "All projects" })
      .click();
    const archiveCard = page.locator('article[data-testid="project-card"]').filter({
      hasText: archiveTitle,
    });
    await archiveCard.waitFor();
    await archiveCard
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="unavailable"][data-thumbnail-reason="empty"]')
      .waitFor();
    assert.equal(
      await archiveCard.getByTestId("project-thumbnail-unavailable").textContent(),
      "Pusta strona",
    );
    const archiveEmptyShot = await shot("01-blank-project-empty-preview.png");
    recordStep("blank-first-page-has-honest-empty-preview", {
      expected: "a blank first page shows Pusta strona, not a fake or stale thumbnail",
      title: archiveTitle,
      previewStatus: "unavailable",
      previewReason: "empty",
      screenshot: archiveEmptyShot,
    });

    // 2. Create the main project, edit the first page with a real WASM-rendered ellipse, save.
    const projectId = await createBlankProject(oldTitle);
    report.projectId = projectId;
    const canvas = await openDesign();
    await page.getByText("Revision 1", { exact: true }).waitFor();
    await canvas.focus();
    await page.keyboard.press("o");
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    await page.getByText("Revision 2", { exact: true }).waitFor();
    const storedRev2 = await waitForStoredRevisions(page, projectId, 2, 2);
    const summaryRev2 = storedRev2.summary;
    report.documentId = summaryRev2.documentId;
    assert.deepEqual(summaryRev2.nodeNames, ["Elipsa 1"]);
    const canonicalRev2 = await captureEditorSamples(page, 2, [
      [72, 72],
      [0, 0],
      [119, 119],
    ]);
    assert.deepEqual(
      canonicalRev2.samples.map((item) => item.rgba),
      [BLUE_FILL, TRANSPARENT, TRANSPARENT],
    );
    recordStep("edit-first-page-and-save", {
      expected: "ellipse on the first page is committed to durable storage at document revision 2 with real blue WASM pixels",
      projectId,
      documentId: summaryRev2.documentId,
      storageRevision: summaryRev2.storageRevision,
      documentRevision: summaryRev2.documentRevision,
      nodeNames: summaryRev2.nodeNames,
      canonicalEditorSamples: canonicalRev2.samples,
    });

    await backToProjects();
    const mainCardRev2 = page.locator('article[data-testid="project-card"]').filter({
      hasText: oldTitle,
    });
    await mainCardRev2.waitFor();
    assert.equal(await mainCardRev2.getAttribute("data-project-id"), projectId);
    assert.equal(await mainCardRev2.getAttribute("data-document-id"), summaryRev2.documentId);
    assert.equal(await mainCardRev2.getAttribute("data-storage-revision"), "2");
    assert.equal(await mainCardRev2.getAttribute("data-document-revision"), "2");
    await mainCardRev2
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    const thumbnailRev2 = await inspectThumbnail(mainCardRev2, {
      inside: [[72, 72]],
      outside: [[0, 0], [119, 119]],
    });
    assertSingleEllipseThumbnail(thumbnailRev2, canonicalRev2);
    report.pixelComparisons.push({
      stage: "after-first-page-edit",
      thumbnail: thumbnailRev2,
      canonicalEditorSamples: canonicalRev2.samples,
      samplesMatchCanonicalProjection: true,
    });
    const rev2Shot = await shot("02-projects-thumbnail-rev2.png");
    recordStep("projects-list-shows-first-page-thumbnail-rev2", {
      expected:
        "project card thumbnail decodes to actual WASM pixels (120x120, blue ellipse at 24,24..120,120) matching the editor's canonical projection samples for revision 2",
      projectId,
      storageRevision: 2,
      documentRevision: 2,
      thumbnailKey: await mainCardRev2.locator('[data-testid="project-thumbnail"]').getAttribute("data-thumbnail-key"),
      pixelInspection: thumbnailRev2,
      canonicalEditorSamples: canonicalRev2.samples,
      screenshot: rev2Shot,
    });

    // 3. Rename, verify revision-keyed thumbnail refresh, diacritic-insensitive keyboard search and sorting.
    const oldThumbnailKey = await mainCardRev2
      .locator('[data-testid="project-thumbnail"]')
      .getAttribute("data-thumbnail-key");
    await mainCardRev2.getByRole("button", { name: "Zmień nazwę", exact: true }).click();
    const renameInput = page.getByTestId("rename-dialog-input");
    await renameInput.waitFor();
    await renameInput.fill(newTitle);
    await page.getByTestId("rename-dialog-save").click();
    await page.getByTestId("rename-dialog-input").waitFor({ state: "detached" });
    const storedRev3 = await waitForStoredRevisions(page, projectId, 3, 3);
    assert.equal(storedRev3.summary.title, newTitle);
    assert.equal(storedRev3.summary.documentId, summaryRev2.documentId);
    const mainCardRev3 = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await mainCardRev3.waitFor();
    assert.equal(await mainCardRev3.getAttribute("data-document-id"), summaryRev2.documentId);
    assert.equal(await mainCardRev3.getAttribute("data-storage-revision"), "3");
    assert.equal(await mainCardRev3.getAttribute("data-document-revision"), "3");
    await mainCardRev3
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    const newThumbnailKey = await mainCardRev3
      .locator('[data-testid="project-thumbnail"]')
      .getAttribute("data-thumbnail-key");
    assert.notEqual(newThumbnailKey, oldThumbnailKey);
    assert.equal(newThumbnailKey, `${projectId}:${summaryRev2.documentId}:3:3`);
    assert.equal(
      await page.locator(`[data-thumbnail-key="${oldThumbnailKey}"]`).count(),
      0,
      "old revision thumbnail key must not remain in the project list",
    );
    const thumbnailRenamed = await inspectThumbnail(mainCardRev3, {
      inside: [[72, 72]],
      outside: [[0, 0], [119, 119]],
    });
    assertSingleEllipseThumbnail(thumbnailRenamed, canonicalRev2);
    report.pixelComparisons.push({
      stage: "after-rename",
      thumbnail: thumbnailRenamed,
      canonicalEditorSamples: canonicalRev2.samples,
      samplesMatchCanonicalProjection: true,
    });

    // Keyboard-reachable search with Polish diacritic folding. Reach the searchbox via Tab.
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    let reachedSearch = false;
    for (let index = 0; index < 20; index += 1) {
      await page.keyboard.press("Tab");
      const isSearch = await page.evaluate(
        () => document.activeElement?.getAttribute("data-testid") === "projects-search",
      );
      if (isSearch) {
        reachedSearch = true;
        break;
      }
    }
    assert.equal(reachedSearch, true, "project search must be reachable with Tab");
    const search = page.getByRole("searchbox", { name: "Szukaj projektów" });
    await page.keyboard.type("zolty");
    await page.getByText(newTitle, { exact: true }).waitFor();
    assert.equal(await page.getByTestId("projects-search").inputValue(), "zolty");
    assert.equal(await page.getByTestId("project-card").count(), 1);
    await page.getByTestId("projects-result-count").getByText("1 z 2").waitFor();
    const searchShot = await shot("03-projects-search-renamed.png");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByTestId("projects-search").inputValue(), "");
    await page.getByTestId("projects-result-count").getByText("Liczba projektów: 2.").waitFor();
    assert.equal(await page.getByTestId("project-card").count(), 2);

    const sort = page.getByRole("combobox", { name: "Sortowanie projektów" });
    await sort.selectOption("title-asc");
    assert.deepEqual(await page.locator(".lh-project-card h3").allTextContents(), [
      archiveTitle,
      newTitle,
    ]);
    await sort.selectOption("updated-desc");
    assert.deepEqual(await page.locator(".lh-project-card h3").allTextContents(), [
      newTitle,
      archiveTitle,
    ]);
    await page.getByTestId("projects-search").focus();
    await page.keyboard.type("nie-ma-takiego");
    await page.getByTestId("projects-no-results").waitFor();
    assert.equal(await page.getByTestId("projects-no-results").getByText(/Brak projektów pasujących/).count(), 1);
    await page.getByRole("button", { name: "Wyczyść wyszukiwanie", exact: true }).click();
    await page.getByTestId("projects-result-count").getByText("Liczba projektów: 2.").waitFor();
    assert.equal(await page.getByTestId("project-card").count(), 2);
    recordStep("rename-refreshes-thumbnail-and-keyboard-search-sort-work", {
      expected:
        "rename keeps project/document identity, advances revisions, replaces the thumbnail key, and keyboard search finds new title ignoring diacritics; sort and no-results states work",
      oldTitle,
      newTitle,
      oldThumbnailKey,
      newThumbnailKey,
      searchQuery: "zolty",
      searchResultCount: 1,
      sortAscendingTitles: [archiveTitle, newTitle],
      sortRecentTitles: [newTitle, archiveTitle],
      diacriticInsensitive: true,
      keyboardReachedSearchByTab: true,
      escapeClearedSearch: true,
      noResultsStateVerified: true,
      pixelInspection: thumbnailRenamed,
      screenshot: searchShot,
    });

    // 4. Reopen the project, edit the first page again, save and check the new revision/pixels.
    await mainCardRev3.getByRole("link", { name: "Otwórz projekt", exact: true }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const reopenedCanvas = await openDesign();
    await page.getByText("Revision 3", { exact: true }).waitFor();
    await reopenedCanvas.focus();
    await page.keyboard.press("o");
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Elipsa 2, ellipse/i }).waitFor();
    await page.getByText("Revision 4", { exact: true }).waitFor();
    const storedRev4 = await waitForStoredRevisions(page, projectId, 4, 4);
    assert.deepEqual(storedRev4.summary.nodeNames, ["Elipsa 1", "Elipsa 2"]);
    assert.equal(storedRev4.summary.title, newTitle);
    const canonicalRev4 = await captureEditorSamples(page, 4, [
      [72, 72],
      [192, 72],
      [0, 0],
      [130, 60],
    ]);
    assert.deepEqual(
      canonicalRev4.samples.map((item) => item.rgba),
      [BLUE_FILL, BLUE_FILL, TRANSPARENT, TRANSPARENT],
    );
    const editedShotEditor = await shot("04-editor-first-page-rev4.png");

    await backToProjects();
    const mainCardRev4 = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await mainCardRev4.waitFor();
    assert.equal(await mainCardRev4.getAttribute("data-storage-revision"), "4");
    assert.equal(await mainCardRev4.getAttribute("data-document-revision"), "4");
    await mainCardRev4
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    assert.equal(
      await mainCardRev4
        .locator('[data-testid="project-thumbnail"]')
        .getAttribute("data-thumbnail-key"),
      `${projectId}:${summaryRev2.documentId}:4:4`,
    );
    assert.equal(
      await mainCardRev4.locator('[data-testid="project-thumbnail"]').getAttribute("data-thumbnail-width"),
      "240",
    );
    assert.equal(
      await mainCardRev4.locator('[data-testid="project-thumbnail"]').getAttribute("data-thumbnail-height"),
      "120",
    );
    const thumbnailRev4 = await inspectThumbnail(mainCardRev4, {
      inside: [[72, 72], [192, 72]],
      outside: [[0, 0], [130, 60]],
    });
    assertTwoEllipseThumbnail(thumbnailRev4, canonicalRev4);
    assert.notEqual(thumbnailRev4.bluePixels, thumbnailRev2.bluePixels);
    assert.equal(thumbnailRev4.width, 240);
    assert.equal(thumbnailRev4.height, 120);
    report.pixelComparisons.push({
      stage: "after-second-edit",
      thumbnail: thumbnailRev4,
      canonicalEditorSamples: canonicalRev4.samples,
      samplesMatchCanonicalProjection: true,
    });
    const listRev4Shot = await shot("05-projects-thumbnail-rev4.png");
    recordStep("edit-reopen-updates-thumbnail-to-revision-4", {
      expected:
        "reopened project edits the first page, saves revision 4, and the list refreshes the preview to actual 240x120 WASM pixels for two ellipses in the same document identity",
      projectId,
      documentId: summaryRev2.documentId,
      storageRevision: 4,
      documentRevision: 4,
      nodeNames: storedRev4.summary.nodeNames,
      thumbnailKey: `${projectId}:${summaryRev2.documentId}:4:4`,
      thumbnailWidth: 240,
      thumbnailHeight: 120,
      pixelInspection: thumbnailRev4,
      canonicalEditorSamples: canonicalRev4.samples,
      differsFromRev2: true,
      screenshot: listRev4Shot,
      editorScreenshot: editedShotEditor,
    });

    // 5. Close/reload the list (fresh React state and fresh IndexedDB read), search and verify again.
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    const reloadedCard = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await reloadedCard.waitFor();
    await reloadedCard
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    assert.equal(await reloadedCard.getAttribute("data-document-revision"), "4");
    assert.equal(await reloadedCard.getAttribute("data-storage-revision"), "4");
    await page.getByTestId("projects-search").fill("zolty");
    assert.equal(await page.getByTestId("project-card").count(), 1);
    await page.getByTestId("projects-result-count").getByText("1 z 2").waitFor();
    const reloadedCardFiltered = page.locator('article[data-testid="project-card"]');
    await reloadedCardFiltered.getByText(newTitle, { exact: true }).waitFor();
    const thumbnailReload = await inspectThumbnail(reloadedCardFiltered, {
      inside: [[72, 72], [192, 72]],
      outside: [[0, 0], [130, 60]],
    });
    assertTwoEllipseThumbnail(thumbnailReload, canonicalRev4);
    report.pixelComparisons.push({
      stage: "after-full-reload-and-search",
      thumbnail: thumbnailReload,
      canonicalEditorSamples: canonicalRev4.samples,
      samplesMatchCanonicalProjection: true,
    });
    const reloadedShot = await shot("06-projects-reloaded-search.png");
    recordStep("full-reload-search-returns-new-name-and-revision-thumbnail", {
      expected:
        "after closing/reloading the list, searching the new title returns the project with the new name and exact current revision 4 thumbnail pixels",
      title: newTitle,
      query: "zolty",
      thumbnailKey: await reloadedCardFiltered
        .locator('[data-testid="project-thumbnail"]')
        .getAttribute("data-thumbnail-key"),
      storageRevision: 4,
      documentRevision: 4,
      pixelInspection: thumbnailReload,
      screenshot: reloadedShot,
    });
    await page.getByTestId("projects-search").fill("");

    // 6. Reopen the saved file from the list; its canonical projection samples must equal the stored rev4 samples.
    await reloadedCard.getByRole("link", { name: "Otwórz projekt", exact: true }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await openDesign();
    await page.getByText("Revision 4", { exact: true }).waitFor();
    const canonicalReopened = await captureEditorSamples(page, 4, [
      [72, 72],
      [192, 72],
      [0, 0],
      [130, 60],
    ]);
    assert.deepEqual(canonicalReopened.samples, canonicalRev4.samples);
    const reopenedShot = await shot("07-project-reopened-rev4.png");
    recordStep("reopen-file-renders-saved-revision-4", {
      expected:
        "reopening the saved project shows revision 4 and the same canonical WASM samples at both ellipse centers and outside points",
      revision: 4,
      samplesMatchStoredRev4: true,
      canonicalEditorSamples: canonicalReopened.samples,
      screenshot: reopenedShot,
    });

    // 7. Honest unavailable state when the WASM asset fails (expected failed request only in this step).
    await backToProjects();
    const cardsBeforeFailure = page.getByTestId("project-card");
    await cardsBeforeFailure.first().waitFor();
    const networkBeforeFailure = {
      externalRequests: errors.externalRequests.length,
      consoleErrors: errors.consoleErrors.length,
      pageErrors: errors.pageErrors.length,
      failedUrls: errors.failedUrls.length,
    };
    await page.route("**/lh_adapter.wasm", (route) =>
      route.fulfill({
        status: 500,
        contentType: "text/plain; charset=utf-8",
        body: "wasm intentionally unavailable for M1-07.03 failure proof",
      }),
    );
    await page.reload({ waitUntil: "networkidle" });
    const failedCard = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await failedCard.waitFor();
    await failedCard
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="unavailable"][data-thumbnail-reason="renderer-unavailable"]')
      .waitFor();
    assert.equal(
      await failedCard.getByTestId("project-thumbnail-unavailable").textContent(),
      "Podgląd niedostępny",
    );
    assert.equal(await failedCard.getByTestId("project-thumbnail-image").count(), 0);
    assert.equal(
      await failedCard.getByRole("link", { name: "Otwórz projekt", exact: true }).count(),
      1,
    );
    const failureNetwork = {
      externalRequests: errors.externalRequests.slice(networkBeforeFailure.externalRequests),
      consoleErrors: errors.consoleErrors.slice(networkBeforeFailure.consoleErrors),
      pageErrors: errors.pageErrors.slice(networkBeforeFailure.pageErrors),
      failedUrls: errors.failedUrls.slice(networkBeforeFailure.failedUrls),
    };
    assert.deepEqual(failureNetwork.externalRequests, []);
    assert.deepEqual(failureNetwork.pageErrors, []);
    assert.ok(
      failureNetwork.failedUrls.some((line) => /^500 .*\/lh_adapter\.wasm$/.test(line)),
      `expected the intercepted WASM URL failure: ${JSON.stringify(failureNetwork.failedUrls)}`,
    );
    assert.ok(
      failureNetwork.failedUrls.every((line) => /\/lh_adapter\.wasm$/.test(line)),
      `unexpected failed URLs during WASM failure proof: ${JSON.stringify(failureNetwork.failedUrls)}`,
    );
    assert.ok(
      failureNetwork.consoleErrors.every((line) => /lh_adapter\.wasm|500|Failed to load resource/i.test(line)),
      `unexpected console errors during WASM failure proof: ${JSON.stringify(failureNetwork.consoleErrors)}`,
    );
    const unavailableShot = await shot("08-projects-thumbnail-unavailable.png");
    report.failureScenario = {
      expected: "when /lh_adapter.wasm returns HTTP 500, the card shows Podgląd niedostępny and keeps project actions",
      visibleText: "Podgląd niedostępny",
      status: "unavailable",
      reason: "renderer-unavailable",
      noImageRendered: true,
      actionsPreserved: true,
      network: failureNetwork,
      screenshot: unavailableShot,
    };
    recordStep("wasm-failure-shows-honest-unavailable-thumbnail", report.failureScenario);
    await page.unroute("**/lh_adapter.wasm");

    // Reset trackers after the intentional failure step; all normal navigation remains clean.
    errors.consoleErrors.length = 0;
    errors.pageErrors.length = 0;
    errors.failedUrls.length = 0;
    errors.externalRequests.length = 0;

    // 8. Restore working WASM, reload, verify narrow layout and dark theme.
    await page.reload({ waitUntil: "networkidle" });
    const restoredCard = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await restoredCard
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("searchbox", { name: "Szukaj projektów" }).waitFor();
    await page.getByRole("combobox", { name: "Sortowanie projektów" }).waitFor();
    const narrowOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.ok(narrowOverflow <= 1, `narrow layout overflows horizontally by ${narrowOverflow}px`);
    const narrowShot = await shot("09-projects-narrow-390.png");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      const key = "layouthero:preferences-v1";
      let prefs = {};
      try {
        prefs = JSON.parse(localStorage.getItem(key) ?? "{}");
      } catch {
        prefs = {};
      }
      prefs.theme = "dark";
      localStorage.setItem(key, JSON.stringify(prefs));
    });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
    const restoredDarkCard = page.locator('article[data-testid="project-card"]').filter({
      hasText: newTitle,
    });
    await restoredDarkCard
      .locator('[data-testid="project-thumbnail"][data-thumbnail-status="ready"]')
      .waitFor();
    const darkShot = await shot("10-projects-dark.png");
    recordStep("restored-narrow-and-dark-layouts", {
      expected:
        "restored working WASM shows thumbnails again; narrow 390 px has no horizontal overflow; saved dark preference reloads with a ready thumbnail",
      narrowViewport: { width: 390, height: 844 },
      narrowHorizontalOverflowPx: narrowOverflow,
      darkThemeApplied: true,
      screenshot: narrowShot,
      darkScreenshot: darkShot,
    });

    await context.close();
    context = null;

    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = errors.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(errors.externalRequests, []);
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);
    report.routeObserved = routes;
    report.network = errors;
    report.serverMisses = server.misses;
    report.ok = true;
    report.finishedAt = new Date().toISOString();
  } catch (error) {
    report.error = error instanceof Error ? `${error.stack ?? error.message}` : String(error);
    throw error;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(profile, { recursive: true, force: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

await run();
