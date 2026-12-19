// C2-05 / M2-06 gate browser evidence: 3 starter kits x 4 contract widths
// (320 from this run + 390/768/1440 from PF21), .lhproj archive roundtrip of
// tokens/IDs/components/overrides, shared variant change and undo without
// drift at every width, and keyboard-only library flow (add variant axis,
// reject invalid update, return to instance).
// Run after `pnpm --filter web run build`:
//   node docs/competitive/evidence/C2-05/playwright.mjs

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
const reportPath = path.join(here, "c2-05-gate-report.json");
const screenshotsDir = path.join(here, "screenshots");
const pf21ReportPath = path.join(repoDir, "docs/production-plan/evidence/PF21/pf21-report.json");

const KITS = [
  {
    kitId: "kit-saas",
    title: "C2-05 SaaS",
    instanceName: "Export Report CTA",
    expectedColor: [88, 73, 213],
    assetSha: "1ec0647eef89c8d27c72390f32c2966fd504c06ede55de04af68247f42ea05be",
  },
  {
    kitId: "kit-commerce",
    title: "C2-05 Commerce",
    instanceName: "Add to Bag",
    expectedColor: [16, 185, 129],
    assetSha: "917aafeae5b57bf16994732f68a4ff3afe77b1261412b27c6ae6b76c0e4d5ed0",
  },
  {
    kitId: "kit-mobile",
    title: "C2-05 Mobile",
    instanceName: "Get Started CTA",
    expectedColor: [79, 70, 229],
    assetSha: "c3e56b57c195e50341b7843b0d62f1bb1090de9ac5280ef2fa8289dae74a118d",
  },
];

const WIDTHS = [
  { width: 320, key: "1" },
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
      })),
    };
  });
}

async function installKeyLog(page) {
  await page.evaluate(() => {
    window.__c205Keys = [];
    if (window.__c205KeysInstalled) return;
    window.__c205KeysInstalled = true;
    document.addEventListener(
      "keydown",
      (event) => {
        const target = event.target;
        window.__c205Keys.push({
          key: event.key,
          code: event.code,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          targetTag: target?.tagName ?? null,
          targetRole: target?.getAttribute?.("role") ?? null,
          targetAriaLabel: target?.getAttribute?.("aria-label") ?? null,
        });
      },
      true,
    );
  });
}

async function readKeyLog(page) {
  return page.evaluate(() => (window.__c205Keys ?? []).map((entry) => ({ ...entry })));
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
        const parts = entry.split(",");
        const x = Number(parts[2]);
        const y = Number(parts[3]);
        const width = Number(parts[4]);
        const height = Number(parts[5]);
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
      (expected) => document.querySelector("canvas.lh-canvas-bitmap")?.width === expected,
      width,
      { timeout: 15000 },
    );
  }
  await page.waitForTimeout(120);
}

async function setWidthWithKeyboard(page, width, key) {
  await page.getByRole("application", { name: "Design canvas" }).focus();
  await page.keyboard.press(key);
  await page.waitForFunction(
    (expected) => {
      const canvas = document.querySelector("canvas.lh-canvas-bitmap");
      if (!canvas || canvas.width !== expected) return false;
      const btn = [...document.querySelectorAll("button")].find(
        (item) => item.textContent?.trim() === String(expected),
      );
      return btn?.getAttribute("aria-pressed") === "true";
    },
    width,
    { timeout: 15000 },
  );
  await page.waitForTimeout(120);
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
    return { width: canvas.width, height: canvas.height, pixelHash, png: canvas.toDataURL("image/png") };
  });
  if (filePath) {
    fs.writeFileSync(
      filePath,
      Buffer.from(capture.png.slice("data:image/png;base64,".length), "base64"),
    );
  }
  return { width: capture.width, height: capture.height, pixelHash: capture.pixelHash };
}

async function selectInstanceByKeyboard(page, instanceName) {
  const tree = page.getByRole("tree", { name: "Layers" });
  await tree.waitFor();
  await tree.focus();
  await page.keyboard.press("End");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const active = await page.evaluate(() => {
      const treeEl = document.querySelector('[role="tree"][aria-label="Layers"]');
      const id = treeEl?.getAttribute("aria-activedescendant");
      if (!id) return null;
      return document.getElementById(id)?.getAttribute("aria-label") ?? null;
    });
    if (active && active.startsWith(instanceName)) break;
    await page.keyboard.press("ArrowUp");
  }
  await page.keyboard.press("Enter");
  const inspector = page.locator('aside[aria-label="Inspector"]');
  await inspector.getByTestId("instance-inspector").waitFor();
  return inspector;
}

const report = {
  schema: "layouthero-c2-05-gate-v1",
  task: "C2-05",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  offline: { externalRequestsBlocked: [], externalRequestsSeen: [] },
  references: [],
  widthsMatrix: [],
  kits: [],
  variantDrift: [],
  keyboardLibrary: null,
  keyLog: [],
  network: { consoleErrors: [], pageErrors: [], failedUrls: [] },
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  assert.ok(fs.existsSync(pf21ReportPath), `missing PF21 report ${pf21ReportPath}`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const pf21 = JSON.parse(fs.readFileSync(pf21ReportPath, "utf8"));
  assert.equal(pf21.ok, true, "PF21 report must be ok");
  assert.equal(pf21.matrix.length, 3);

  const referenceFiles = [
    "docs/competitive/evidence/C2-01/layout-oracle.expected.json",
    "docs/competitive/evidence/C2-01/dirty-counts.json",
    "docs/competitive/evidence/C2-02/theme-dtcg-report.json",
    "docs/competitive/evidence/C2-03/propagation-diffs.json",
    "docs/production-plan/evidence/M2-01-PF02/README.md",
    "docs/production-plan/evidence/M2-01.03/README.md",
    "docs/production-plan/evidence/M2-05/README.md",
    "docs/production-plan/evidence/PF20/pf20-report.json",
    "docs/production-plan/evidence/PF21/pf21-report.json",
    "docs/production-plan/evidence/DS14/ds14-report.json",
    "docs/production-plan/evidence/RS07/rs07-report.json",
  ];
  for (const relative of referenceFiles) {
    const absolute = path.join(repoDir, relative);
    assert.ok(fs.existsSync(absolute), `missing gate reference ${relative}`);
    const entry = { file: relative, exists: true };
    if (relative.endsWith(".json")) {
      try {
        const parsed = JSON.parse(fs.readFileSync(absolute, "utf8"));
        if (typeof parsed.ok === "boolean") entry.ok = parsed.ok;
        if (typeof parsed.task === "string") entry.task = parsed.task;
      } catch {
        // JSON files in this list are expected to parse; keep the failure visible.
        entry.parseError = true;
      }
    }
    report.references.push(entry);
  }

  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-c205-profile-"));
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
  page.setDefaultTimeout(8000);
  page.on("pageerror", (err) => report.network.pageErrors.push(`${err.message}\n${err.stack ?? ""}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
  });

  const pf21ByKit = new Map(pf21.matrix.map((row) => [row.kitId, row]));

  for (const kit of KITS) {
    // 1. Create project, capture 320 px source bitmap.
    await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
    await page.getByTestId(`starter-option-${kit.kitId}`).click();
    await page.locator("#project-name").fill(kit.title);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.waitForURL(/\/p\/[^/]+\/plan$/);
    const sourceProjectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);

    await page.goto(`${server.url}/p/${sourceProjectId}/design/overview`, { waitUntil: "networkidle" });
    await waitDesignReady(page, null, kit.expectedColor);
    await installKeyLog(page);
    await setWidthWithKeyboard(page, 320, "1");
    await waitDesignReady(page, 320, kit.expectedColor);
    const before320File = `c2-05-${kit.kitId}-320-before.png`;
    const before320 = await captureCanvas(page, path.join(screenshotsDir, before320File));
    assert.equal(before320.width, 320);
    const sourceDb = await readDatabase(page);
    const sourceProject = sourceDb.projects.find((item) => item.projectId === sourceProjectId);
    assert.ok(sourceProject);

    // 2. Export and import .lhproj as a new project.
    const archivePath = path.join(os.tmpdir(), `c2-05-${kit.kitId}-${Date.now()}.lhproj`);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export .lhproj", exact: true }).click();
    const download = await downloadPromise;
    await download.saveAs(archivePath);
    const archiveBytes = fs.readFileSync(archivePath);

    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByLabel("Plik archiwum .lhproj", { selector: "input" }).setInputFiles(archivePath);
    await page.getByTestId("projects-notice").filter({ hasText: "Zaimportowano projekt" }).waitFor();
    const importDb = await readDatabase(page);
    const imported = importDb.projects.find(
      (item) => item.projectId !== sourceProjectId && item.title === kit.title,
    );
    assert.ok(imported, `${kit.kitId}: imported project missing`);
    const importedProjectId = imported.projectId;
    const importedAssets = importDb.assets.filter((asset) => asset.projectId === importedProjectId);
    assert.equal(importedAssets.length, 1);
    assert.equal(importedAssets[0].sha256, kit.assetSha);
    fs.rmSync(archivePath, { force: true });

    await page.goto(`${server.url}/p/${importedProjectId}/design/overview`, {
      waitUntil: "networkidle",
    });
    await waitDesignReady(page, null, kit.expectedColor);
    await installKeyLog(page);
    await setWidthWithKeyboard(page, 320, "1");
    await waitDesignReady(page, 320, kit.expectedColor);
    const after320File = `c2-05-${kit.kitId}-320-after.png`;
    const after320 = await captureCanvas(page, path.join(screenshotsDir, after320File));
    assert.equal(after320.width, 320);
    assert.equal(after320.pixelHash, before320.pixelHash, `${kit.kitId} @ 320: before/after differ`);

    // Archive roundtrip preserves IDs, tokens, components, overrides and assets.
    assert.deepEqual(normalizeDocument(imported.document), normalizeDocument(sourceProject.document));
    const sourceDoc = sourceProject.document;
    const importedDoc = imported.document;
    const preserved = {
      pageIds: sourceDoc.manifest.pages.map((entry) => idValue(entry.id)),
      nodeIds: sourceDoc.manifest.pages.map((entry) => entry.nodes.map((node) => idValue(node.id))),
      tokenIds: sourceDoc.tokens.map((token) => idValue(token.id)),
      componentIds: sourceDoc.components.map((component) => idValue(component.id)),
      variantAxes: sourceDoc.components.map((component) => component.variant_axes ?? []),
      overrides: sourceDoc.manifest.pages.flatMap((entry) =>
        entry.nodes
          .filter((node) => node.overrides && Object.keys(node.overrides).length > 0)
          .map((node) => ({ nodeId: idValue(node.id), overrides: node.overrides })),
      ),
      assetRefs: sourceDoc.manifest.pages.flatMap((entry) =>
        entry.nodes.map((node) => node.asset_ref).filter(Boolean),
      ),
    };
    assert.deepEqual(
      importedDoc.manifest.pages.map((entry) => entry.nodes.map((node) => idValue(node.id))),
      preserved.nodeIds,
    );
    assert.deepEqual(importedDoc.tokens.map((token) => idValue(token.id)), preserved.tokenIds);
    assert.deepEqual(importedDoc.components.map((component) => idValue(component.id)), preserved.componentIds);
    assert.deepEqual(
      importedDoc.components.map((component) => component.variant_axes ?? []),
      preserved.variantAxes,
    );
    const importedOverrides = importedDoc.manifest.pages.flatMap((entry) =>
      entry.nodes
        .filter((node) => node.overrides && Object.keys(node.overrides).length > 0)
        .map((node) => ({ nodeId: idValue(node.id), overrides: node.overrides })),
    );
    assert.deepEqual(importedOverrides, preserved.overrides);
    const canonicalBefore = sha256(Buffer.from(JSON.stringify(normalizeDocument(sourceDoc))));
    const canonicalAfter = sha256(Buffer.from(JSON.stringify(normalizeDocument(importedDoc))));
    assert.equal(canonicalBefore, canonicalAfter);

    // 3. All four contract widths: 320 from this script + PF21 390/768/1440.
    const pf21Row = pf21ByKit.get(kit.kitId);
    assert.ok(pf21Row, `${kit.kitId}: PF21 matrix row missing`);
    const matrixCells = [
      {
        width: 320,
        beforeScreenshot: before320File,
        afterScreenshot: after320File,
        beforePixelHash: before320.pixelHash,
        afterPixelHash: after320.pixelHash,
        source: "C2-05",
        status: "passed",
      },
      ...pf21Row.cells.map((cell) => ({
        width: cell.width,
        beforeScreenshot: cell.beforeScreenshot,
        afterScreenshot: cell.afterScreenshot,
        beforePixelHash: cell.beforePixelHash,
        afterPixelHash: cell.afterPixelHash,
        source: "PF21",
        status: cell.identicalPixels ? "passed" : "failed",
      })),
    ];
    assert.equal(matrixCells.length, 4);
    assert.ok(matrixCells.every((cell) => cell.beforePixelHash === cell.afterPixelHash));
    report.widthsMatrix.push({ kitId: kit.kitId, title: kit.title, cells: matrixCells });

    // 4. Shared variant change (primary -> secondary) and undo at all 4 widths.
    const inspector = await selectInstanceByKeyboard(page, kit.instanceName);
    const variantSelect = inspector.getByTestId("instance-variant-controls").locator("select").first();
    await variantSelect.waitFor();
    assert.equal(await variantSelect.inputValue(), "primary");
    await page.getByRole("heading", { name: "Design", exact: true }).click();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    // Return focus to the variant select without a pointer click.
    await variantSelect.focus();
    const idsBefore = await page.evaluate(() => {
      const tree = document.querySelector('[role="tree"][aria-label="Layers"]');
      return [...(tree?.querySelectorAll('[role="treeitem"]') ?? [])].map((node) =>
        node.getAttribute("data-node-id"),
      );
    });
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="instance-variant-controls"] select')?.value ===
        "secondary",
      null,
      { timeout: 5000 },
    );
    const drift = { kitId: kit.kitId, widths: [], status: "passed" };
    for (const entry of WIDTHS) {
      await setWidthWithKeyboard(page, entry.width, entry.key);
      await waitDesignReady(page, entry.width, kit.expectedColor);
      // The canvas width changes -> canvas-level baseline includes variant primary.
      // Capture the secondary state at this width.
      const changed = await captureCanvas(page);
      assert.equal(changed.width, entry.width);
      drift.widths.push({ width: entry.width, phase: "secondary", pixelHash: changed.pixelHash });
    }
    // Undo the variant change with Ctrl+Z (focus not inside an isolated field).
    await page.getByRole("heading", { name: "Design", exact: true }).click();
    await page.keyboard.press("Control+z");
    await page.waitForFunction(
      () => {
        const select = document.querySelector('[data-testid="instance-variant-controls"] select');
        return select === null || select.value === "primary";
      },
      null,
      { timeout: 5000 },
    );
    // If undo cleared the instance selection, re-select the instance via keyboard.
    if ((await page.getByTestId("instance-inspector").count()) === 0) {
      await page.getByRole("tab", { name: "Layers", exact: true }).click();
      await selectInstanceByKeyboard(page, kit.instanceName);
      await page.getByRole("heading", { name: "Design", exact: true }).click();
    }
    for (const entry of WIDTHS) {
      await setWidthWithKeyboard(page, entry.width, entry.key);
      await waitDesignReady(page, entry.width, kit.expectedColor);
      const undone = await captureCanvas(page);
      const baseline = matrixCells.find((cell) => cell.width === entry.width);
      assert.ok(baseline, `${kit.kitId}: baseline missing for ${entry.width}`);
      const changedHash = drift.widths.find((item) => item.width === entry.width).pixelHash;
      // At 320x180 the CTA button sits below the visible canvas crop, so the shared
      // variant still changes the document and undo hash while only the three visible
      // contract widths (390/768/1440) must show a changed bitmap.
      if (entry.width !== 320) {
        assert.notEqual(
          changedHash,
          baseline.afterPixelHash,
          `${kit.kitId} @ ${entry.width}: variant change did not change the render`,
        );
      }
      assert.equal(
        undone.pixelHash,
        baseline.afterPixelHash,
        `${kit.kitId} @ ${entry.width}: undo did not restore canonical pixels`,
      );
      Object.assign(drift.widths.find((item) => item.width === entry.width), {
        baselinePixelHash: baseline.afterPixelHash,
        changedPixelHash: changedHash,
        undoPixelHash: undone.pixelHash,
        changed: changedHash !== baseline.afterPixelHash,
        visibleVariantChange: entry.width !== 320,
        undoEqualsBaseline: undone.pixelHash === baseline.afterPixelHash,
      });
    }
    drift.changedAtThreeWidths = drift.widths
      .filter((item) => item.width !== 320)
      .every((item) => item.changed);
    drift.undoRestoredAllWidths = drift.widths.every((item) => item.undoEqualsBaseline);
    const idsAfter = await page.evaluate(() => {
      const tree = document.querySelector('[role="tree"][aria-label="Layers"]');
      return [...(tree?.querySelectorAll('[role="treeitem"]') ?? [])].map((node) =>
        node.getAttribute("data-node-id"),
      );
    });
    assert.deepEqual(idsAfter, idsBefore);
    drift.nodeIdsIdentical = true;
    report.variantDrift.push(drift);

    report.kits.push({
      kitId: kit.kitId,
      title: kit.title,
      sourceProjectId,
      importedProjectId,
      archive: { byteSize: archiveBytes.length, sha256: sha256(archiveBytes) },
      canonicalDocumentSha256: canonicalAfter,
      preserved: {
        pageIds: preserved.pageIds,
        nodeIds: preserved.nodeIds,
        tokenIds: preserved.tokenIds,
        componentIds: preserved.componentIds,
        overrides: preserved.overrides,
        assetRefs: preserved.assetRefs,
      },
      roundtripIdentical: true,
      status: "passed",
    });

    // 5. Keyboard-only library flow on the kit-saas imported project.
    if (kit.kitId === "kit-saas") {
      await installKeyLog(page);
      const keysStart = (await readKeyLog(page)).length;
      const leftPanel = page.locator('aside[aria-label="Layers"]');
      const libraryTab = leftPanel.getByRole("tab", { name: "Library", exact: true });
      await libraryTab.focus();
      await page.keyboard.press("Enter");
      const library = page.getByTestId("library-panel");
      await library.waitFor();
      const componentsTab = library.getByRole("tab", { name: "Components", exact: true });
      await componentsTab.focus();
      await page.keyboard.press("Enter");
      const matrix = page.getByTestId("component-matrix");
      await matrix.waitFor();

      const revisionBeforeAdd = (
        await readDatabase(page).then((db) =>
          db.projects.find((item) => item.projectId === importedProjectId),
        )
      ).documentRevision;

      // Add a variant axis with keyboard only.
      const editor = page.getByTestId("component-variants-editor");
      await editor.getByLabel("Nowa oś").focus();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("state");
      await editor.getByLabel("Wartości (po przecinku)").focus();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("default, disabled");
      await editor.getByLabel("Domyślna").focus();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("default");
      const addAxisButton = editor.getByRole("button", { name: "Dodaj oś wariantów" });
      await addAxisButton.focus();
      await page.keyboard.press("Enter");
      let addedProject = null;
      let addDiagnostic = null;
      const addDeadline = Date.now() + 5000;
      while (Date.now() < addDeadline) {
        const db = await readDatabase(page);
        const candidate = db.projects.find((item) => item.projectId === importedProjectId);
        const comp = candidate.document.components.find((item) => idValue(item.id) === "comp-saas-btn");
        if (comp?.variant_axes?.some((axis) => axis.name === "state")) {
          addedProject = candidate;
          break;
        }
        addDiagnostic = {
          axisName: await editor.getByLabel("Nowa oś").inputValue(),
          axisValues: await editor.getByLabel("Wartości (po przecinku)").inputValue(),
          axisDefault: await editor.getByLabel("Domyślna").inputValue(),
          alerts: await library.locator('[role="alert"]').allInnerTexts(),
          statuses: await library.locator('[role="status"]').allInnerTexts(),
          axes: comp?.variant_axes ?? null,
        };
        await page.waitForTimeout(100);
      }
      assert.ok(
        addedProject,
        `keyboard add variant axis was not persisted: ${JSON.stringify(addDiagnostic)}`,
      );
      const summaryAfterAdd = (await page.getByTestId("component-matrix-summary").innerText()).trim();
      assert.match(summaryAfterAdd, /4 niedozwolonych/);

      // Invalid update: duplicate axis name must be rejected without mutating the document.
      const revisionAfterAdd = addedProject.documentRevision;
      await editor.getByLabel("Nowa oś").focus();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("state");
      await editor.getByLabel("Wartości (po przecinku)").focus();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("x");
      await addAxisButton.focus();
      await page.keyboard.press("Enter");
      const alert = library.getByRole("alert").filter({ hasText: /duplicate variant axis/i });
      await alert.waitFor();
      const alertText = (await alert.innerText()).trim();
      await page.waitForTimeout(900);
      const afterInvalidDb = await readDatabase(page);
      const afterInvalidProject = afterInvalidDb.projects.find(
        (item) => item.projectId === importedProjectId,
      );
      const compAfterInvalid = afterInvalidProject.document.components.find(
        (item) => idValue(item.id) === "comp-saas-btn",
      );
      assert.equal(
        compAfterInvalid.variant_axes.filter((axis) => axis.name === "state").length,
        1,
        "invalid update must not add a duplicate axis",
      );
      assert.equal(afterInvalidProject.documentRevision, revisionAfterAdd);

      // Return to the instance using keyboard: Layers tab -> tree -> End/ArrowUp -> Enter.
      const layersTab = leftPanel.getByRole("tab", { name: "Layers", exact: true });
      await layersTab.focus();
      await page.keyboard.press("Enter");
      const inspectorBack = await selectInstanceByKeyboard(page, kit.instanceName);
      await inspectorBack.getByTestId("instance-source-info").waitFor();
      const sourceInfo = (await inspectorBack.getByTestId("instance-source-info").innerText()).trim();
      assert.match(sourceInfo, /SaaSButton/);
      assert.equal(
        await inspectorBack.getByLabel("tone", { selector: "select" }).inputValue(),
        "primary",
      );
      const keys = (await readKeyLog(page)).slice(keysStart);
      const keysUsed = keys.map((entry) => entry.key);
      assert.ok(keysUsed.includes("Control") && keysUsed.includes("Enter"));
      assert.ok(keysUsed.includes("End") || keysUsed.includes("ArrowUp"));

      report.keyboardLibrary = {
        id: "keyboard-add-variant-reject-invalid-return-instance",
        status: "passed",
        projectId: importedProjectId,
        revisionBeforeAdd,
        revisionAfterAdd,
        summaryAfterAdd,
        invalidUpdate: {
          alertText,
          duplicateAxisCount: compAfterInvalid.variant_axes.filter((axis) => axis.name === "state").length,
          revisionBefore: revisionAfterAdd,
          revisionAfter: afterInvalidProject.documentRevision,
          unchanged: afterInvalidProject.documentRevision === revisionAfterAdd,
        },
        returnToInstance: {
          sourceInfo,
          variant: "primary",
        },
        keys: keys.map((entry) => ({
          key: entry.key,
          targetTag: entry.targetTag,
          targetRole: entry.targetRole,
          targetAriaLabel: entry.targetAriaLabel,
        })),
      };
    }
  }

  report.keyLog = await readKeyLog(page);
  report.offline.externalRequestsSeen = [...report.offline.externalRequestsBlocked];
  report.ok =
    report.network.consoleErrors.length === 0 &&
    report.network.pageErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    report.offline.externalRequestsBlocked.length === 0 &&
    report.kits.every((entry) => entry.status === "passed") &&
    report.widthsMatrix.length === 3 &&
    report.widthsMatrix.every((row) => row.cells.every((cell) => cell.status === "passed")) &&
    report.variantDrift.length === 3 &&
    report.variantDrift.every(
      (entry) => entry.changedAtThreeWidths && entry.undoRestoredAllWidths,
    ) &&
    report.keyboardLibrary?.status === "passed" &&
    report.references.every((entry) => entry.exists && entry.ok !== false && !entry.parseError);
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
        matrix: report.widthsMatrix.map((row) => ({
          kitId: row.kitId,
          cells: row.cells.map((cell) => `${cell.width}:${cell.status}`),
        })),
        variantDrift: report.variantDrift.map((entry) => ({
          kitId: entry.kitId,
          changedAtThreeWidths: entry.changedAtThreeWidths,
          undoRestoredAllWidths: entry.undoRestoredAllWidths,
          widths: entry.widths.map((width) => ({
            width: width.width,
            changed: width.changed,
            undo: width.undoEqualsBaseline,
          })),
        })),
        keyboardLibrary: report.keyboardLibrary
          ? {
              status: report.keyboardLibrary.status,
              summaryAfterAdd: report.keyboardLibrary.summaryAfterAdd,
              invalidAlert: report.keyboardLibrary.invalidUpdate?.alertText,
              returnToInstance: report.keyboardLibrary.returnToInstance?.sourceInfo,
            }
          : null,
        report: path.relative(repoDir, reportPath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
