// PF21 browser evidence: compare each starter kit before and after .lhproj import
// at 390, 768 and 1440 px, change an instance variant with the keyboard and undo it,
// and prove that width preview alone does not change the base revision.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/PF21/playwright.mjs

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
const reportPath = path.join(here, "pf21-report.json");
const screenshotsDir = path.join(here, "screenshots");
const archivesDir = path.join(here, "archives");

const KITS = [
  {
    kitId: "kit-saas",
    title: "PF21 SaaS",
    instanceName: "Export Report CTA",
    expectedColor: [88, 73, 213],
    assetSha: "1ec0647eef89c8d27c72390f32c2966fd504c06ede55de04af68247f42ea05be",
  },
  {
    kitId: "kit-commerce",
    title: "PF21 Commerce",
    instanceName: "Add to Bag",
    expectedColor: [16, 185, 129],
    assetSha: "917aafeae5b57bf16994732f68a4ff3afe77b1261412b27c6ae6b76c0e4d5ed0",
  },
  {
    kitId: "kit-mobile",
    title: "PF21 Mobile",
    instanceName: "Get Started CTA",
    expectedColor: [79, 70, 229],
    assetSha: "c3e56b57c195e50341b7843b0d62f1bb1090de9ac5280ef2fa8289dae74a118d",
  },
];

const WIDTHS = [
  { width: 390, key: "2" },
  { width: 768, key: "3" },
  { width: 1440, key: "4" },
];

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
  const dirs = fs
    .readdirSync(root)
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(a.slice("chromium-".length)) - Number(b.slice("chromium-".length)));
  const latest = dirs.at(-1);
  if (!latest) throw new Error(`no Playwright Chromium under ${root}`);
  return path.join(root, latest, "chrome-linux64/chrome");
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

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function idValue(value) {
  return typeof value === "string" ? value : value?.value ?? null;
}

function normalizeDocument(document) {
  const copy = structuredClone(document);
  if (typeof copy.manifest.project_id === "string") copy.manifest.project_id = "<project-id>";
  else copy.manifest.project_id.value = "<project-id>";
  if (typeof copy.manifest.document_id === "string") copy.manifest.document_id = "<document-id>";
  else copy.manifest.document_id.value = "<document-id>";
  return copy;
}

function previewRevisionGate(before, after) {
  if (before === after) return { ok: true, blocked: false, reason: null };
  return {
    ok: false,
    blocked: true,
    reason: `preview changed base revision: before ${before}, after ${after}`,
  };
}

async function readDatabase(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("layouthero-checkpoints");
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["projects", "assets"], "readonly");
    const getAll = (store) =>
      new Promise((resolve, reject) => {
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const projects = await getAll("projects");
    const assets = await getAll("assets");
    db.close();
    return {
      projects: projects.map((project) => ({
        projectId: project.projectId,
        documentId: project.documentId,
        title: project.title,
        storageRevision: project.storageRevision,
        documentRevision: project.documentRevision,
        document: JSON.parse(project.documentJson),
      })),
      assets: assets.map((asset) => ({
        assetKey: asset.assetKey,
        projectId: asset.projectId,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        bytesSha256: null,
      })),
    };
  });
}

async function installKeyLog(page) {
  await page.evaluate(() => {
    window.__pf21KeyLog = [];
    if (window.__pf21KeyListenerInstalled) return;
    window.__pf21KeyListenerInstalled = true;
    document.addEventListener(
      "keydown",
      (event) => {
        const target = event.target;
        window.__pf21KeyLog.push({
          key: event.key,
          code: event.code,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          targetTag: target?.tagName ?? null,
          targetRole: target?.getAttribute?.("role") ?? null,
          targetAriaLabel: target?.getAttribute?.("aria-label") ?? null,
          targetId: target?.id || null,
        });
      },
      true,
    );
  });
}

async function readKeyLog(page) {
  return page.evaluate(() => (window.__pf21KeyLog ?? []).map((entry) => ({ ...entry })));
}

async function readImageLayers(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas.lh-canvas-bitmap");
    const raw = canvas?.getAttribute("data-image-layers") ?? "";
    if (!raw) return [];
    return raw.split(";").map((entry) => {
      const [nodeId, sha256, x, y, width, height] = entry.split(",");
      return {
        nodeId,
        sha256,
        x: Number(x),
        y: Number(y),
        width: Number(width),
        height: Number(height),
      };
    });
  });
}

async function waitForPixels(page, color, minimum = 20) {
  await page.waitForFunction(
    ({ rgb, minimum }) => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      const raw = canvas.getAttribute("data-image-layers") ?? "";
      if (!raw) return false;
      for (const entry of raw.split(";")) {
        const [, , x, y, width, height] = entry.split(",").map((value, index) =>
          index < 2 ? value : Number(value),
        );
        const bx = Math.max(0, Math.floor(x));
        const by = Math.max(0, Math.floor(y));
        const bw = Math.max(0, Math.min(canvas.width - bx, Math.ceil(width)));
        const bh = Math.max(0, Math.min(canvas.height - by, Math.ceil(height)));
        if (bw <= 0 || bh <= 0) continue;
        const data = ctx.getImageData(bx, by, bw, bh).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (
            Math.abs(data[i] - rgb[0]) <= 2 &&
            Math.abs(data[i + 1] - rgb[1]) <= 2 &&
            Math.abs(data[i + 2] - rgb[2]) <= 2 &&
            data[i + 3] > 245
          ) {
            count += 1;
          }
        }
        if (count >= minimum) return true;
      }
      return false;
    },
    { rgb: color, minimum },
    { timeout: 20000 },
  );
}

async function setWidthWithKeyboard(page, width, key) {
  const app = page.getByRole("application", { name: "Design canvas" });
  await app.focus();
  await page.keyboard.press(key);
  await page.waitForFunction(
    (expected) => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      if (!canvas || canvas.width !== expected) return false;
      const buttons = [...document.querySelectorAll("button")];
      const btn = buttons.find((item) => item.textContent?.trim() === String(expected));
      return btn?.getAttribute("aria-pressed") === "true";
    },
    width,
    { timeout: 15000 },
  );
}

async function waitDesignReady(page, width, color) {
  await page.getByRole("application", { name: "Design canvas" }).waitFor();
  await page.waitForFunction(
    () => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      return Boolean(canvas?.getAttribute("data-image-layers"));
    },
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(
    () => document.querySelectorAll("[data-missing-asset]").length === 0,
    null,
    { timeout: 10000 },
  );
  await waitForPixels(page, color, 20);
  if (width) {
    await page.waitForFunction(
      (expected) => {
        const canvas = document.querySelector("canvas.lh-canvas-bitmap");
        return canvas?.width === expected;
      },
      width,
      { timeout: 15000 },
    );
  }
  await page.waitForTimeout(150);
}

async function captureCanvas(page, filePath) {
  const capture = await page.evaluate(async () => {
    const canvas = document.querySelector("canvas.lh-canvas-bitmap");
    if (!canvas) throw new Error("canvas missing");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context missing");
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const digest = await crypto.subtle.digest("SHA-256", pixels);
    const pixelHash = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return {
      width: canvas.width,
      height: canvas.height,
      pixelHash,
      png: canvas.toDataURL("image/png"),
      imageLayers: canvas.getAttribute("data-image-layers") ?? "",
    };
  });
  fs.writeFileSync(
    filePath,
    Buffer.from(capture.png.slice("data:image/png;base64,".length), "base64"),
  );
  return {
    width: capture.width,
    height: capture.height,
    pixelHash: capture.pixelHash,
    imageLayers: capture.imageLayers,
  };
}

async function waitForPersistedVariant(page, projectId, expectedTone) {
  const deadline = Date.now() + 12000;
  let last = null;
  while (Date.now() < deadline) {
    const db = await readDatabase(page);
    const project = db.projects.find((item) => item.projectId === projectId);
    const instance = project?.document.manifest.pages
      .flatMap((entry) => entry.nodes)
      .find((node) => node.kind === "instance");
    last = {
      tone: instance?.variant?.tone ?? null,
      revision: project?.documentRevision ?? null,
      storageRevision: project?.storageRevision ?? null,
    };
    if (last.tone === expectedTone) return { db, ...last };
    await page.waitForTimeout(100);
  }
  throw new Error(
    `variant tone ${expectedTone} was not persisted for ${projectId}; last=${JSON.stringify(last)}`,
  );
}

function instanceSnapshot(document) {
  return document.manifest.pages.flatMap((page) =>
    page.nodes
      .filter((node) => node.kind === "instance")
      .map((node) => ({
        id: idValue(node.id),
        name: node.name,
        componentRef: idValue(node.component_ref),
        variant: node.variant ?? {},
        overrides: node.overrides ?? {},
      })),
  );
}

const report = {
  schema: "layouthero-pf21-three-widths-after-import-v1",
  task: "PF21",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  offline: { externalRequestsBlocked: [], externalRequestsSeen: [] },
  widths: WIDTHS.map((entry) => entry.width),
  matrix: [],
  kits: [],
  keyboardVariants: [],
  keyLog: [],
  previewRevisionGate: null,
  network: { consoleErrors: [], pageErrors: [], failedUrls: [] },
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  fs.mkdirSync(archivesDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-pf21-profile-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: findChrome(),
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  report.chromium = context.browser()?.version() ?? "chromium";

  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(server.url) || url.startsWith("data:") || url.startsWith("blob:")) {
      await route.continue();
      return;
    }
    report.offline.externalRequestsBlocked.push(`${route.request().method()} ${url}`);
    await route.abort();
  });

  const page = context.pages()[0] ?? (await context.newPage());
  page.on("pageerror", (err) => report.network.pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
  });

  for (const kit of KITS) {
    // 1. Create the starter kit project.
    await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
    await page.getByTestId(`starter-option-${kit.kitId}`).click();
    await page.locator("#project-name").fill(kit.title);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.waitForURL(/\/p\/[^/]+\/plan$/);
    const sourceProjectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);

    // 2. Open Design, capture 390/768/1440 via keyboard width shortcuts.
    await page.goto(`${server.url}/p/${sourceProjectId}/design/overview`, {
      waitUntil: "networkidle",
    });
    await waitDesignReady(page, null, kit.expectedColor);
    await installKeyLog(page);
    const baselineDb = await readDatabase(page);
    const baseline = baselineDb.projects.find((item) => item.projectId === sourceProjectId);
    assert.ok(baseline, `${kit.kitId}: source project missing`);
    const sourceBaseRevision = baseline.documentRevision;
    const beforeShots = {};
    const beforeLayers = {};
    for (const entry of WIDTHS) {
      await setWidthWithKeyboard(page, entry.width, entry.key);
      await waitDesignReady(page, entry.width, kit.expectedColor);
      const file = `pf21-${kit.kitId}-${entry.width}-before.png`;
      const capture = await captureCanvas(page, path.join(screenshotsDir, file));
      assert.equal(capture.width, entry.width, `${kit.kitId} @ ${entry.width}: canvas width`);
      const layers = await readImageLayers(page);
      assert.equal(layers.length, 1, `${kit.kitId} @ ${entry.width}: expected one image layer`);
      assert.equal(layers[0].sha256, kit.assetSha);
      beforeShots[entry.width] = { file, ...capture };
      beforeLayers[entry.width] = layers;
    }
    const sourceWidthKeys = await readKeyLog(page);
    const afterPreviewDb = await readDatabase(page);
    const sourceAfterPreview = afterPreviewDb.projects.find(
      (item) => item.projectId === sourceProjectId,
    );
    const sourcePreviewGate = previewRevisionGate(
      sourceBaseRevision,
      sourceAfterPreview.documentRevision,
    );
    assert.equal(
      sourcePreviewGate.ok,
      true,
      `${kit.kitId}: width preview changed source base revision`,
    );
    assert.equal(sourceAfterPreview.storageRevision, baseline.storageRevision);

    // 3. Export .lhproj.
    const archivePath = path.join(archivesDir, `pf21-${kit.kitId}.lhproj`);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export .lhproj", exact: true }).click();
    const download = await downloadPromise;
    await download.saveAs(archivePath);
    const archiveBytes = fs.readFileSync(archivePath);
    assert.ok(archiveBytes.length > 0, `${kit.kitId}: empty archive`);

    // 4. Import as a new project through the Projects UI.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByLabel("Plik archiwum .lhproj", { selector: "input" }).setInputFiles(archivePath);
    await page.getByTestId("projects-notice").filter({ hasText: "Zaimportowano projekt" }).waitFor();
    const afterImportDb = await readDatabase(page);
    const imported = afterImportDb.projects.find(
      (item) => item.projectId !== sourceProjectId && item.title === kit.title,
    );
    assert.ok(imported, `${kit.kitId}: imported project missing`);
    const importedProjectId = imported.projectId;
    assert.notEqual(importedProjectId, sourceProjectId);
    assert.notEqual(
      idValue(imported.document.manifest.document_id),
      idValue(baseline.document.manifest.document_id),
    );

    // 5. Open the imported project's Design, capture the same widths via keyboard.
    await page.goto(`${server.url}/p/${importedProjectId}/design/overview`, {
      waitUntil: "networkidle",
    });
    await waitDesignReady(page, null, kit.expectedColor);
    await installKeyLog(page);
    const importedBaselineDb = await readDatabase(page);
    const importedBaseline = importedBaselineDb.projects.find(
      (item) => item.projectId === importedProjectId,
    );
    const importedBaseRevision = importedBaseline.documentRevision;
    const afterShots = {};
    const afterLayers = {};
    const matrixRow = { kitId: kit.kitId, title: kit.title, cells: [] };
    for (const entry of WIDTHS) {
      await setWidthWithKeyboard(page, entry.width, entry.key);
      await waitDesignReady(page, entry.width, kit.expectedColor);
      const file = `pf21-${kit.kitId}-${entry.width}-after.png`;
      const capture = await captureCanvas(page, path.join(screenshotsDir, file));
      assert.equal(capture.width, entry.width, `${kit.kitId} @ ${entry.width}: imported canvas width`);
      const layers = await readImageLayers(page);
      assert.equal(layers.length, 1, `${kit.kitId} @ ${entry.width}: imported image layers`);
      assert.equal(layers[0].sha256, kit.assetSha);
      assert.equal(
        capture.pixelHash,
        beforeShots[entry.width].pixelHash,
        `${kit.kitId} @ ${entry.width}: before/after canvas pixels differ`,
      );
      assert.equal(
        capture.imageLayers,
        beforeShots[entry.width].imageLayers,
        `${kit.kitId} @ ${entry.width}: before/after image layer ids differ`,
      );
      assert.deepEqual(layers, beforeLayers[entry.width]);
      afterShots[entry.width] = { file, ...capture };
      afterLayers[entry.width] = layers;
      matrixRow.cells.push({
        width: entry.width,
        key: entry.key,
        beforeScreenshot: beforeShots[entry.width].file,
        afterScreenshot: file,
        beforePixelHash: beforeShots[entry.width].pixelHash,
        afterPixelHash: capture.pixelHash,
        identicalPixels: true,
        beforeImageLayers: beforeLayers[entry.width],
        afterImageLayers: layers,
        status: "passed",
      });
    }
    const importedWidthKeys = await readKeyLog(page);
    const importedAfterPreviewDb = await readDatabase(page);
    const importedAfterPreview = importedAfterPreviewDb.projects.find(
      (item) => item.projectId === importedProjectId,
    );
    const importedPreviewGate = previewRevisionGate(
      importedBaseRevision,
      importedAfterPreview.documentRevision,
    );
    assert.equal(
      importedPreviewGate.ok,
      true,
      `${kit.kitId}: width preview changed imported base revision`,
    );
    assert.equal(importedAfterPreview.storageRevision, importedBaseline.storageRevision);

    // 6. IDs, overrides, variants and document structure are identical after import.
    const sourceDoc = baseline.document;
    const importedDoc = importedBaseline.document;
    assert.deepEqual(normalizeDocument(importedDoc), normalizeDocument(sourceDoc));
    const sourceNodeIds = sourceDoc.manifest.pages.map((pageDoc) => ({
      pageId: idValue(pageDoc.id),
      nodeIds: pageDoc.nodes.map((node) => idValue(node.id)),
    }));
    const importedNodeIds = importedDoc.manifest.pages.map((pageDoc) => ({
      pageId: idValue(pageDoc.id),
      nodeIds: pageDoc.nodes.map((node) => idValue(node.id)),
    }));
    assert.deepEqual(importedNodeIds, sourceNodeIds);
    const sourceInstances = instanceSnapshot(sourceDoc);
    const importedInstances = instanceSnapshot(importedDoc);
    assert.deepEqual(importedInstances, sourceInstances);
    assert.equal(sourceInstances.length, 1);
    const sourceOverrides = sourceDoc.manifest.pages.flatMap((pageDoc) =>
      pageDoc.nodes
        .filter((node) => node.overrides && Object.keys(node.overrides).length > 0)
        .map((node) => ({ nodeId: idValue(node.id), overrides: node.overrides })),
    );
    const importedOverrides = importedDoc.manifest.pages.flatMap((pageDoc) =>
      pageDoc.nodes
        .filter((node) => node.overrides && Object.keys(node.overrides).length > 0)
        .map((node) => ({ nodeId: idValue(node.id), overrides: node.overrides })),
    );
    assert.deepEqual(importedOverrides, sourceOverrides);
    assert.deepEqual(importedWidthKeys.map((entry) => entry.key), WIDTHS.map((entry) => entry.key));

    report.matrix.push(matrixRow);
    report.kits.push({
      kitId: kit.kitId,
      title: kit.title,
      sourceProjectId,
      importedProjectId,
      sourceDocumentId: idValue(sourceDoc.manifest.document_id),
      importedDocumentId: idValue(importedDoc.manifest.document_id),
      archive: {
        file: path.relative(repoDir, archivePath),
        byteSize: archiveBytes.length,
        sha256: sha256(archiveBytes),
      },
      nodeIdsIdentical: true,
      overridesIdentical: true,
      variantsIdentical: true,
      nodeIdCount: sourceNodeIds.reduce((sum, pageDoc) => sum + pageDoc.nodeIds.length, 0),
      overridesCount: sourceOverrides.length,
      instanceCount: sourceInstances.length,
      instances: sourceInstances,
      before: beforeShots,
      after: afterShots,
      sourcePreviewRevision: {
        before: sourceBaseRevision,
        after: sourceAfterPreview.documentRevision,
        unchanged: true,
      },
      importedPreviewRevision: {
        before: importedBaseRevision,
        after: importedAfterPreview.documentRevision,
        unchanged: true,
      },
      status: "passed",
    });

    // 7. Keyboard variant change on the imported project, then undo with Ctrl+Z.
    const instanceRow = page.getByRole("treeitem", { name: new RegExp(`^${kit.instanceName}`) });
    await instanceRow.waitFor();
    await instanceRow.click();
    const variantControls = page.getByTestId("instance-variant-controls");
    await variantControls.waitFor();
    const toneSelect = variantControls.locator("select").first();
    await toneSelect.waitFor();
    assert.equal(await toneSelect.inputValue(), "primary");
    await installKeyLog(page);
    await toneSelect.focus();
    const keysBeforeChange = await readKeyLog(page);
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(
      () => document.querySelector('[data-testid="instance-variant-controls"] select')?.value === "secondary",
      null,
      { timeout: 5000 },
    );
    const changed = await waitForPersistedVariant(page, importedProjectId, "secondary");
    const secondaryScreenshot = `pf21-${kit.kitId}-variant-secondary.png`;
    await page.screenshot({ path: path.join(screenshotsDir, secondaryScreenshot) });

    await page.getByRole("heading", { name: "Design", exact: true }).click();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(
      () => document.querySelector('[data-testid="instance-variant-controls"] select')?.value === "primary",
      null,
      { timeout: 5000 },
    );
    const undone = await waitForPersistedVariant(page, importedProjectId, "primary");
    const keyLog = await readKeyLog(page);
    const variantKeys = keyLog.slice(keysBeforeChange.length);
    const arrowKey = variantKeys.find(
      (entry) => entry.key === "ArrowDown" && entry.targetTag === "SELECT",
    );
    const undoKey = variantKeys.find(
      (entry) => entry.key.toLowerCase() === "z" && (entry.ctrlKey || entry.metaKey),
    );
    assert.ok(arrowKey, `${kit.kitId}: ArrowDown on variant select was not logged`);
    assert.ok(undoKey, `${kit.kitId}: Ctrl+Z undo key was not logged`);
    // Undo is a real command, not a preview action: it may advance the revision.
    assert.notEqual(changed.storageRevision, importedBaseline.storageRevision);
    assert.notEqual(undone.storageRevision, changed.storageRevision);

    report.keyboardVariants.push({
      kitId: kit.kitId,
      projectId: importedProjectId,
      instanceName: kit.instanceName,
      axis: "tone",
      from: "primary",
      to: "secondary",
      persistedRevision: changed.storageRevision,
      documentRevisionAfterChange: changed.revision,
      afterUndo: "primary",
      storageRevisionAfterUndo: undone.storageRevision,
      documentRevisionAfterUndo: undone.revision,
      keys: variantKeys,
      secondaryScreenshot,
      status: arrowKey && undoKey ? "passed" : "failed",
    });
    report.keyLog.push(
      ...sourceWidthKeys.map((entry) => ({ phase: "source-widths", kitId: kit.kitId, ...entry })),
      ...importedWidthKeys.map((entry) => ({
        phase: "imported-widths",
        kitId: kit.kitId,
        ...entry,
      })),
      ...variantKeys.map((entry) => ({ phase: "variant-and-undo", kitId: kit.kitId, ...entry })),
    );
    report.previewRevisionGate ??= {
      source: sourcePreviewGate,
      imported: importedPreviewGate,
    };
  }

  // Negative probe: if preview alone changed the base revision, the gate blocks acceptance.
  const tampered = previewRevisionGate(1, 2);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.blocked, true);
  report.previewRevisionGate = {
    ...report.previewRevisionGate,
    observedUnchanged: report.kits.every(
      (kit) =>
        kit.sourcePreviewRevision.unchanged && kit.importedPreviewRevision.unchanged,
    ),
    negativeProbe: {
      id: "preview-changes-base-revision-blocks-acceptance",
      tamperedBefore: 1,
      tamperedAfter: 2,
      result: tampered,
      status: tampered.blocked ? "passed" : "failed",
    },
  };

  report.offline.externalRequestsSeen = [...report.offline.externalRequestsBlocked];
  report.ok =
    report.network.consoleErrors.length === 0 &&
    report.network.pageErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    report.offline.externalRequestsBlocked.length === 0 &&
    report.matrix.every((row) => row.cells.every((cell) => cell.status === "passed")) &&
    report.kits.every((kit) => kit.status === "passed") &&
    report.keyboardVariants.every((entry) => entry.status === "passed") &&
    report.previewRevisionGate.observedUnchanged === true &&
    report.previewRevisionGate.negativeProbe.status === "passed";
} catch (error) {
  report.error = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
  report.ok = false;
} finally {
  report.finishedAt = new Date().toISOString();
  if (context) await context.close().catch(() => {});
  if (server) await server.close().catch(() => {});
  if (userDataDir) fs.rmSync(userDataDir, { recursive: true, force: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        error: report.error,
        matrix: report.matrix.map((row) => ({
          kitId: row.kitId,
          cells: row.cells.map((cell) => `${cell.width}:${cell.status}`),
        })),
        keyboardVariants: report.keyboardVariants.map((entry) => ({
          kitId: entry.kitId,
          status: entry.status,
        })),
        negative: report.previewRevisionGate?.negativeProbe ?? null,
        report: path.relative(repoDir, reportPath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
