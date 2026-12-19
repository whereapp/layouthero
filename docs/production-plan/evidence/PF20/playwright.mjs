// PF20 browser evidence: render project image assets from stored SHA-256 bytes,
// open three starter templates in an empty offline profile, and reattach a
// missing asset layer. Run after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/PF20/playwright.mjs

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
const reportPath = path.join(here, "pf20-report.json");
const manifestPath = path.join(here, "pf20-manifest.json");
const screenshotsDir = path.join(here, "screenshots");
const replacementSvgPath = path.join(here, "pf20-replacement.svg");

const TEMPLATES = [
  {
    kitId: "kit-saas",
    title: "PF20 SaaS",
    expectedColor: [88, 73, 213],
    assetSha: "1ec0647eef89c8d27c72390f32c2966fd504c06ede55de04af68247f42ea05be",
  },
  {
    kitId: "kit-commerce",
    title: "PF20 Commerce",
    expectedColor: [16, 185, 129],
    assetSha: "917aafeae5b57bf16994732f68a4ff3afe77b1261412b27c6ae6b76c0e4d5ed0",
  },
  {
    kitId: "kit-mobile",
    title: "PF20 Mobile",
    expectedColor: [79, 70, 229],
    assetSha: "c3e56b57c195e50341b7843b0d62f1bb1090de9ac5280ef2fa8289dae74a118d",
  },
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
        document: JSON.parse(project.documentJson),
      })),
      assets: assets.map((asset) => ({
        assetKey: asset.assetKey,
        projectId: asset.projectId,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        width: asset.width,
        height: asset.height,
        bytes: Array.from(asset.bytes),
      })),
    };
  });
}

async function waitForPersistedAssetRef(page, projectId, sha256) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const db = await readDatabase(page);
    const project = db.projects.find((item) => item.projectId === projectId);
    const node = project?.document.manifest.pages
      .flatMap((entry) => entry.nodes)
      .find((candidate) => candidate.kind === "image");
    if (node?.asset_ref === sha256) return db;
    await page.waitForTimeout(100);
  }
  throw new Error(`asset_ref was not persisted for ${projectId}`);
}

async function readCanvasColor(page, imageBox, color) {
  return page.evaluate(
    ({ box, rgb }) => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      if (!canvas) return { ok: false, reason: "canvas missing" };
      const ctx = canvas.getContext("2d");
      if (!ctx) return { ok: false, reason: "2d context missing" };
      const x = Math.max(0, Math.floor(box.x));
      const y = Math.max(0, Math.floor(box.y));
      const width = Math.max(0, Math.min(canvas.width - x, Math.ceil(box.width)));
      const height = Math.max(0, Math.min(canvas.height - y, Math.ceil(box.height)));
      const data = ctx.getImageData(x, y, width, height).data;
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
      return { ok: true, count, sampledPixels: width * height };
    },
    { box: imageBox, rgb: color },
  );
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

async function waitForImagePixels(page, box, color, minimum = 40) {
  await page.waitForFunction(
    ({ box, rgb, minimum }) => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      if (!canvas) return false;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      const x = Math.max(0, Math.floor(box.x));
      const y = Math.max(0, Math.floor(box.y));
      const width = Math.max(0, Math.min(canvas.width - x, Math.ceil(box.width)));
      const height = Math.max(0, Math.min(canvas.height - y, Math.ceil(box.height)));
      if (width <= 0 || height <= 0) return false;
      const data = ctx.getImageData(x, y, width, height).data;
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
      return count >= minimum;
    },
    { box, rgb: color, minimum },
    { timeout: 15000 },
  );
}

function manifestEntries(db, projectId, screenshots) {
  const project = db.projects.find((item) => item.projectId === projectId);
  assert.ok(project, `project ${projectId} missing from IndexedDB`);
  const assets = db.assets
    .filter((asset) => asset.projectId === projectId)
    .map((asset) => ({
      sha256: asset.sha256,
      computedSha256: sha256(Buffer.from(asset.bytes)),
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
      width: asset.width,
      height: asset.height,
      assetKey: asset.assetKey,
    }));
  const imageNodes = project.document.manifest.pages
    .flatMap((page) => page.nodes)
    .filter((node) => node.kind === "image" && node.asset_ref)
    .map((node) => ({
      nodeId: node.id.value ?? node.id,
      name: node.name,
      assetRef: node.asset_ref,
      geometry: node.geometry,
    }));
  const usageByAsset = {};
  for (const node of imageNodes) {
    usageByAsset[node.assetRef] = (usageByAsset[node.assetRef] ?? 0) + 1;
  }
  return {
    projectId,
    documentId: project.documentId,
    title: project.title,
    assets: assets.map((asset) => ({
      ...asset,
      usageCount: usageByAsset[asset.sha256] ?? 0,
    })),
    imageNodes,
    screenshots,
  };
}

const report = {
  schema: "layouthero-pf20-render-from-archive-v1",
  task: "PF20",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  offline: { externalRequestsBlocked: [], externalRequestsSeen: [] },
  templates: [],
  negative: null,
  manifest: "docs/production-plan/evidence/PF20/pf20-manifest.json",
  network: { consoleErrors: [], pageErrors: [], failedUrls: [] },
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  assert.ok(fs.existsSync(replacementSvgPath), `missing ${replacementSvgPath}`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-pf20-profile-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: findChrome(),
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  report.chromium = context.browser()?.version() ?? "chromium";

  // Empty profile, offline beyond the local static app server.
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

  const manifest = {
    schema: "layouthero-pf20-asset-manifest-v1",
    task: "PF20",
    generatedAt: report.startedAt,
    templates: [],
    negative: null,
  };

  for (const template of TEMPLATES) {
    await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
    await page.getByTestId(`starter-option-${template.kitId}`).click();
    await page.locator("#project-name").fill(template.title);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.waitForURL(/\/p\/[^/]+\/plan$/);
    const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
    await page.goto(`${server.url}/p/${projectId}/design/overview`, { waitUntil: "networkidle" });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.waitForFunction(
      () => document.querySelectorAll('[data-missing-asset]').length === 0,
    );
    await page.waitForFunction(
      () => {
        const canvas = document.querySelector("canvas.lh-canvas-bitmap");
        return Boolean(canvas?.getAttribute("data-image-layers"));
      },
    );
    const layers = await readImageLayers(page);
    assert.equal(layers.length, 1, `${template.kitId}: expected one projected image layer`);
    assert.equal(layers[0].sha256, template.assetSha);
    await waitForImagePixels(page, layers[0], template.expectedColor, 40);
    const pixels = await readCanvasColor(page, layers[0], template.expectedColor);
    assert.ok(pixels.ok && pixels.count >= 40, `${template.kitId}: image pixels not painted`);

    const db = await readDatabase(page);
    const project = db.projects.find((item) => item.projectId === projectId);
    assert.ok(project, `${template.kitId}: project not stored`);
    const assets = db.assets.filter((asset) => asset.projectId === projectId);
    assert.equal(assets.length, 1);
    assert.equal(assets[0].sha256, template.assetSha);
    assert.equal(sha256(Buffer.from(assets[0].bytes)), template.assetSha);
    const imageNodes = project.document.manifest.pages
      .flatMap((entry) => entry.nodes)
      .filter((node) => node.kind === "image" && node.asset_ref === template.assetSha);
    assert.equal(imageNodes.length, 1);

    const screenshot = `pf20-${template.kitId}.png`;
    await page.screenshot({ path: path.join(screenshotsDir, screenshot) });
    const check = {
      id: `template-${template.kitId}`,
      status: "passed",
      title: template.title,
      projectId,
      assetSha256: template.assetSha,
      assetMimeType: assets[0].mimeType,
      assetByteSize: assets[0].byteSize,
      assetUsageCount: imageNodes.length,
      imageLayers: layers,
      expectedColor: template.expectedColor,
      paintedColorPixels: pixels.count,
      missingPlaceholders: 0,
      screenshot,
    };
    report.templates.push(check);
    manifest.templates.push(
      manifestEntries(db, projectId, [screenshot]),
    );
  }

  // Projects list: thumbnails must also compose the stored images.
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="project-card"]').first().waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="project-card"]').length === 3,
  );
  await page.waitForTimeout(500);
  const cardsScreenshot = "pf20-projects.png";
  await page.screenshot({ path: path.join(screenshotsDir, cardsScreenshot) });
  const thumbnailSources = await page.locator('[data-testid="project-card"] img').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("src") ?? ""),
  );
  assert.equal(thumbnailSources.length, 3);
  assert.ok(thumbnailSources.every((src) => src.startsWith("data:image/png;base64,")));
  report.projects = {
    cardCount: 3,
    thumbnailImages: thumbnailSources.length,
    thumbnailSourcePrefix: "data:image/png;base64,",
    screenshot: cardsScreenshot,
  };

  // Negative: remove one asset, verify the missing layer with reattach action, then reattach.
  const negativeTemplate = TEMPLATES[1];
  const negativeProject = report.templates[1].projectId;
  await page.goto(`${server.url}/p/${negativeProject}/design/overview`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("application", { name: "Design canvas" }).waitFor();
  await page.getByRole("button", { name: "Assets", exact: true }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const missing = page.locator(`[data-missing-asset]`).first();
  await missing.waitFor();
  assert.equal(await missing.getAttribute("data-missing-asset"), negativeTemplate.assetSha);
  const reattachButton = missing.getByRole("button", { name: "Podepnij zasób" });
  await reattachButton.waitFor();
  const missingScreenshot = "pf20-missing-asset.png";
  await page.screenshot({ path: path.join(screenshotsDir, missingScreenshot) });
  const dbMissing = await readDatabase(page);
  const assetsMissing = dbMissing.assets.filter((asset) => asset.projectId === negativeProject);
  assert.equal(assetsMissing.length, 0);

  await reattachButton.click();
  await page
    .getByLabel("Plik zasobu do ponownego podpięcia", { selector: "input" })
    .setInputFiles(replacementSvgPath);
  await page.locator("[data-missing-asset]").waitFor({ state: "detached" });
  const replacementBytes = fs.readFileSync(replacementSvgPath);
  const replacementSha = sha256(replacementBytes);
  const layersAfter = await readImageLayers(page);
  assert.equal(layersAfter.length, 1);
  assert.equal(layersAfter[0].sha256, replacementSha);
  await waitForImagePixels(page, layersAfter[0], [255, 0, 170], 40);
  const pixelsAfter = await readCanvasColor(page, layersAfter[0], [255, 0, 170]);
  assert.ok(pixelsAfter.ok && pixelsAfter.count >= 40);

  const dbAfter = await waitForPersistedAssetRef(page, negativeProject, replacementSha);
  const assetsAfter = dbAfter.assets.filter((asset) => asset.projectId === negativeProject);
  assert.equal(assetsAfter.length, 1);
  assert.equal(assetsAfter[0].sha256, replacementSha);
  assert.equal(sha256(Buffer.from(assetsAfter[0].bytes)), replacementSha);
  const projectAfter = dbAfter.projects.find((item) => item.projectId === negativeProject);
  const nodeAfter = projectAfter.document.manifest.pages
    .flatMap((entry) => entry.nodes)
    .find((node) => node.kind === "image");
  assert.equal(nodeAfter.asset_ref, replacementSha);
  const reattachedScreenshot = "pf20-reattached.png";
  await page.screenshot({ path: path.join(screenshotsDir, reattachedScreenshot) });

  report.negative = {
    id: "missing-asset-reattach",
    status: "passed",
    projectId: negativeProject,
    missingAssetSha256: negativeTemplate.assetSha,
    missingScreenshot,
    reattachButton: "Podepnij zasób",
    replacementAssetSha256: replacementSha,
    replacementUsageCount: 1,
    reattachedColorPixels: pixelsAfter.count,
    reattachedScreenshot,
  };
  manifest.negative = manifestEntries(dbAfter, negativeProject, [
    missingScreenshot,
    reattachedScreenshot,
  ]);

  report.offline.externalRequestsSeen = [...report.offline.externalRequestsBlocked];
  report.ok =
    report.network.consoleErrors.length === 0 &&
    report.network.pageErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    report.offline.externalRequestsBlocked.length === 0;
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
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
        templates: report.templates.map(({ id, status }) => ({ id, status })),
        negative: report.negative ? { id: report.negative.id, status: report.negative.status } : null,
        report: path.relative(repoDir, reportPath),
        manifest: path.relative(repoDir, manifestPath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
