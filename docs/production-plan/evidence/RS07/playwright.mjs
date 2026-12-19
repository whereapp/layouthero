// RS07 browser evidence for full .lhproj export, clear and atomic import.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/RS07/playwright.mjs
//
// Uses a fresh temporary persistent Chromium profile against the local static
// apps/web/dist server. No external network, no real user data.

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
const archivePath = path.join(here, "rs07-roundtrip.lhproj");
const reportPath = path.join(here, "rs07-report.json");
const diffPath = path.join(here, "rs07-diff.json");
const screenshotsDir = path.join(here, "screenshots");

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

function parseArchive(buffer) {
  const entries = {};
  let offset = 0;
  while (offset + 4 <= buffer.length) {
    const nameLen = buffer.readUInt32LE(offset);
    offset += 4;
    if (offset + nameLen + 4 > buffer.length) throw new Error(`truncated name for entry at ${offset}`);
    const name = buffer.subarray(offset, offset + nameLen).toString("utf8");
    offset += nameLen;
    const dataLen = buffer.readUInt32LE(offset);
    offset += 4;
    if (offset + dataLen > buffer.length) throw new Error(`truncated data for ${name}`);
    entries[name] = buffer.subarray(offset, offset + dataLen);
    offset += dataLen;
  }
  if (offset !== buffer.length) throw new Error("trailing archive bytes");
  return entries;
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function diffValues(left, right, pathName, out) {
  if (left === right) return;
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object" ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    out.push({ path: pathName, before: left, after: right });
    return;
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  const keys = new Set([...leftKeys, ...rightKeys]);
  for (const key of [...keys].sort()) {
    if (!(key in left)) {
      out.push({ path: `${pathName}.${key}`, before: "<missing>", after: right[key] });
    } else if (!(key in right)) {
      out.push({ path: `${pathName}.${key}`, before: left[key], after: "<missing>" });
    } else {
      diffValues(left[key], right[key], `${pathName}.${key}`, out);
    }
  }
}

function idValue(value) {
  return typeof value === "string" ? value : value?.value ?? null;
}

function normalizeDocument(document) {
  const copy = structuredClone(document);
  if (typeof copy.manifest.project_id === "string") {
    copy.manifest.project_id = "<new-project-id>";
  } else {
    copy.manifest.project_id.value = "<new-project-id>";
  }
  if (typeof copy.manifest.document_id === "string") {
    copy.manifest.document_id = "<new-document-id>";
  } else {
    copy.manifest.document_id.value = "<new-document-id>";
  }
  return copy;
}

async function stageLink(page, name) {
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name, exact: true })
    .click();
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
        formatVersion: project.formatVersion,
        storageRevision: project.storageRevision,
        documentRevision: project.documentRevision,
        writerTabId: project.writerTabId,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        document: JSON.parse(project.documentJson),
        documentJson: project.documentJson,
      })),
      assets: assets.map((asset) => ({
        projectId: asset.projectId,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        width: asset.width,
        height: asset.height,
        license: asset.license,
        source: asset.source,
        bytes: Array.from(asset.bytes),
      })),
    };
  });
}

const report = {
  schema: "layouthero-rs07-lhproj-roundtrip-v1",
  task: "RS07",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  route:
    "/projects/new (kit-saas) -> /p/:id/plan -> /p/:id/design/overview -> export .lhproj -> trash permanently -> import truncated -> import .lhproj -> reload design",
  archive: null,
  checks: [],
  network: {
    consoleErrors: [],
    pageErrors: [],
    failedUrls: [],
    externalRequests: [],
  },
  serverMisses: [],
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-rs07-profile-"));

  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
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

  // 1. Create a real starter project with tokens, a component and an SVG asset.
  await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
  await page.getByTestId("starter-option-kit-saas").click();
  await page.getByLabel("Nazwa projektu").fill("RS07 Roundtrip");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  const sourceProjectId = new URL(page.url()).pathname.split("/")[2];
  assert.ok(sourceProjectId, "source project id missing");
  await stageLink(page, "Design");
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor();
  await page.getByRole("treeitem").first().waitFor();
  const sourceState = await readDatabase(page);
  assert.equal(sourceState.projects.length, 1);
  assert.equal(sourceState.projects[0].projectId, sourceProjectId);
  assert.ok(sourceState.projects[0].document.tokens.length > 0, "starter kit tokens missing");
  assert.ok(sourceState.projects[0].document.components.length > 0, "starter kit component missing");
  assert.ok(sourceState.assets.length > 0, "starter kit asset missing");

  // 2. Export .lhproj through the product button.
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .lhproj", exact: true }).click();
  const download = await downloadPromise;
  await download.saveAs(archivePath);
  const archiveBytes = fs.readFileSync(archivePath);
  const entries = parseArchive(archiveBytes);
  const manifest = JSON.parse(entries["manifest.json"].toString("utf8"));
  const exportedDocument = JSON.parse(entries["document.json"].toString("utf8"));
  const assetEntryNames = Object.keys(entries).filter((name) => name.startsWith("assets/"));
  assert.equal(manifest.archive_version, 1);
  assert.equal(manifest.format_version, 1);
  assert.equal(manifest.document.sha256, sha256(entries["document.json"]));
  assert.equal(manifest.document.byte_size, entries["document.json"].length);
  assert.equal(manifest.document.title, "RS07 Roundtrip");
  assert.equal(manifest.document.revision, 1);
  assert.equal(manifest.tokens.count, exportedDocument.tokens.length);
  assert.ok(manifest.dependencies.assets.length > 0);
  for (const assetName of assetEntryNames) {
    const digest = assetName.slice("assets/".length);
    assert.equal(sha256(entries[assetName]), digest);
  }
  report.archive = {
    file: "rs07-roundtrip.lhproj",
    suggestedFilename: download.suggestedFilename(),
    byteSize: archiveBytes.length,
    sha256: sha256(archiveBytes),
    entries: Object.keys(entries),
    manifest: {
      archive_version: manifest.archive_version,
      format_version: manifest.format_version,
      document: manifest.document,
      tokens: manifest.tokens,
      dependencies: manifest.dependencies,
      assetKeys: Object.keys(manifest.assets),
    },
  };

  // 3. Clear local data through the product: trash then permanently delete.
  await page.getByRole("link", { name: "All projects" }).click();
  await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
  await page.getByTestId("delete-project-button").click();
  await page.getByTestId("delete-confirm").click();
  await page.getByTestId("trash-item").waitFor();
  await page.getByTestId("delete-trash-button").click();
  await page.getByTestId("trash-delete-confirm").click();
  await page.getByText(/Nie masz jeszcze lokalnych projektów/i).waitFor();
  const cleared = await readDatabase(page);
  assert.equal(cleared.projects.length, 0);
  assert.equal(cleared.assets.length, 0);
  const clearedScreenshot = "rs07-01-cleared.png";
  await page.screenshot({ path: path.join(screenshotsDir, clearedScreenshot) });
  report.checks.push({
    id: "export-and-clear",
    status: "passed",
    exported: {
      archiveSha256: report.archive.sha256,
      entries: Object.keys(entries),
      manifestDocument: manifest.document,
      manifestTokens: manifest.tokens,
      manifestDependencies: manifest.dependencies,
    },
    cleared: { projects: cleared.projects.length, assets: cleared.assets.length },
    evidence: [clearedScreenshot],
  });

  // 4. Negative: an incomplete/truncated package must be rejected before any project entry.
  const archiveInput = page.getByLabel("Plik archiwum .lhproj", { selector: "input" });
  const truncated = archiveBytes.subarray(0, archiveBytes.length - 9);
  await archiveInput.setInputFiles({
    name: "rs07-incomplete.lhproj",
    mimeType: "application/octet-stream",
    buffer: truncated,
  });
  await page.getByRole("alert").filter({ hasText: "Nieprawidłowe dane projektu" }).waitFor();
  const afterRejected = await readDatabase(page);
  assert.equal(afterRejected.projects.length, 0);
  assert.equal(afterRejected.assets.length, 0);
  const rejectedScreenshot = "rs07-02-incomplete-rejected.png";
  await page.screenshot({ path: path.join(screenshotsDir, rejectedScreenshot) });
  report.checks.push({
    id: "incomplete-package-rejected",
    status: "passed",
    input: { kind: "truncated .lhproj", removedBytes: 9, bytes: truncated.length },
    errorText: (await page.getByRole("alert").innerText()).trim(),
    projectsAfter: afterRejected.projects.length,
    assetsAfter: afterRejected.assets.length,
    evidence: [rejectedScreenshot],
  });

  // 5. Import the valid archive through the Projects UI.
  await archiveInput.setInputFiles(archivePath);
  await page.getByTestId("project-title").filter({ hasText: "RS07 Roundtrip" }).waitFor();
  await page.getByTestId("projects-notice").filter({ hasText: "Zaimportowano projekt" }).waitFor();
  const importedState = await readDatabase(page);
  assert.equal(importedState.projects.length, 1);
  assert.equal(importedState.assets.length, sourceState.assets.length);
  const importedProject = importedState.projects[0];
  const importedDocument = importedProject.document;
  const importedAssets = importedState.assets;

  const changedPaths = [];
  diffValues(sourceState.projects[0].document, importedDocument, "document", changedPaths);
  const expectedChangedPaths = [
    "document.manifest.document_id",
    "document.manifest.project_id",
  ];
  assert.deepEqual(changedPaths.map((item) => item.path), expectedChangedPaths);
  assert.deepEqual(normalizeDocument(sourceState.projects[0].document), normalizeDocument(importedDocument));
  const pageNodeIds = importedDocument.manifest.pages[0].nodes.map((node) => idValue(node.id));
  const sourceNodeIds = sourceState.projects[0].document.manifest.pages[0].nodes.map((node) => idValue(node.id));
  assert.ok(pageNodeIds.every(Boolean), "imported node ids missing");
  assert.deepEqual(pageNodeIds, sourceNodeIds);
  const tokenIds = importedDocument.tokens.map((token) => idValue(token.id));
  assert.ok(tokenIds.every(Boolean), "imported token ids missing");
  assert.deepEqual(tokenIds, sourceState.projects[0].document.tokens.map((token) => idValue(token.id)));
  const componentIds = importedDocument.components.map((component) => idValue(component.id));
  assert.ok(componentIds.every(Boolean), "imported component ids missing");
  assert.deepEqual(componentIds, sourceState.projects[0].document.components.map((component) => idValue(component.id)));
  const referencedAssetHashes = new Set(
    importedDocument.manifest.pages
      .flatMap((pageDoc) => pageDoc.nodes)
      .map((node) => node.asset_ref)
      .filter(Boolean),
  );
  const archiveAssetHashes = new Set(assetEntryNames.map((name) => name.slice("assets/".length)));
  assert.deepEqual(referencedAssetHashes, archiveAssetHashes);
  const importedAssetDigests = [];
  for (const asset of importedAssets) {
    const bytes = Buffer.from(asset.bytes);
    const digest = sha256(bytes);
    assert.equal(digest, asset.sha256);
    assert.ok(archiveAssetHashes.has(digest));
    const archiveBytesForAsset = entries[`assets/${digest}`];
    assert.ok(archiveBytesForAsset, `missing archive asset ${digest}`);
    assert.ok(archiveBytesForAsset.equals(bytes), `asset bytes differ for ${digest}`);
    importedAssetDigests.push({
      sha256: digest,
      byteSize: bytes.length,
      mimeType: asset.mimeType,
      referencedByDocument: referencedAssetHashes.has(digest),
      archiveSha256Matches: true,
    });
  }
  const importedScreenshot = "rs07-03-imported-projects.png";
  await page.screenshot({ path: path.join(screenshotsDir, importedScreenshot) });
  const diffReport = {
    schema: "layouthero-rs07-diff-v1",
    sourceProjectId,
    importedProject: {
      projectId: importedProject.projectId,
      documentId: importedProject.documentId,
      title: importedProject.title,
      storageRevision: importedProject.storageRevision,
      documentRevision: importedProject.documentRevision,
    },
    directDocumentDiff: changedPaths,
    normalizedDocumentEqual: true,
    preservedReferences: {
      pageNodeIds,
      tokenIds,
      componentIds,
      referencedAssetHashes: [...referencedAssetHashes].sort(),
    },
    assets: importedAssetDigests,
    archive: {
      sha256: report.archive.sha256,
      entries: Object.keys(entries),
      manifest: manifest,
    },
  };
  fs.writeFileSync(diffPath, `${JSON.stringify(diffReport, null, 2)}\n`);
  report.checks.push({
    id: "atomic-import-roundtrip",
    status: "passed",
    importedProject: diffReport.importedProject,
    changedPaths: changedPaths.map((item) => item.path),
    normalizedDocumentEqual: true,
    assets: importedAssetDigests.length,
    evidence: [importedScreenshot, "rs07-diff.json"],
  });

  // 6. Reopen the imported project, check layers and persistence after reload.
  await page.getByTestId("project-card").getByRole("link", { name: "Otwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await stageLink(page, "Design");
  await canvas.waitFor();
  await page.getByRole("treeitem").first().waitFor();
  const layersBeforeReload = await page
    .getByRole("treeitem")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
  const designUrl = page.url();
  await page.reload({ waitUntil: "networkidle" });
  await canvas.waitFor();
  await page.getByRole("treeitem").first().waitFor();
  const layersAfterReload = await page
    .getByRole("treeitem")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
  assert.deepEqual(layersAfterReload, layersBeforeReload);
  assert.ok(layersAfterReload.length > 0);
  const designScreenshot = "rs07-04-imported-design.png";
  await page.screenshot({ path: path.join(screenshotsDir, designScreenshot) });
  report.checks.push({
    id: "reload-persistence",
    status: "passed",
    designUrl: new URL(designUrl).pathname,
    layersBeforeReload,
    layersAfterReload,
    evidence: [designScreenshot],
  });

  report.serverMisses = server.misses;
  report.ok =
    report.network.consoleErrors.length === 0 &&
    report.network.pageErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    report.network.externalRequests.length === 0;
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
        checks: report.checks.map(({ id, status }) => ({ id, status })),
        report: path.relative(repoDir, reportPath),
        diff: path.relative(repoDir, diffPath),
        archive: path.relative(repoDir, archivePath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
