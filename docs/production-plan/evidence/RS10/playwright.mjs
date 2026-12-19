// RS10 browser evidence: double import of the same .lhproj package.
// Run from the repository root after building web and generating RS07 archive:
//   pnpm --filter web run build
//   node docs/production-plan/evidence/RS07/playwright.mjs
//   node docs/production-plan/evidence/RS10/playwright.mjs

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
const archivePath = path.resolve(here, "../RS07/rs07-roundtrip.lhproj");
const reportPath = path.join(here, "rs10-report.json");
const screenshotsDir = path.join(here, "screenshots");

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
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
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const isStaticAsset = pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm";
    const filePath = isStaticAsset
      ? path.resolve(distDir, "." + pathname)
      : path.resolve(distDir, "index.html");
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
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
    const tx = db.transaction(["projects", "assets", "trash"], "readonly");
    const getAll = (store) =>
      new Promise((resolve, reject) => {
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const projects = await getAll("projects");
    const assets = await getAll("assets");
    const trash = await getAll("trash");
    db.close();
    return {
      projects: projects.map((project) => {
        const document = JSON.parse(project.documentJson);
        return {
          projectId: project.projectId,
          documentId: project.documentId,
          title: project.title,
          storageRevision: project.storageRevision,
          documentRevision: project.documentRevision,
          documentSha256: null,
          documentJson: project.documentJson,
          document,
        };
      }),
      assets: assets.map((asset) => ({
        assetKey: asset.assetKey,
        projectId: asset.projectId,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        bytes: Array.from(asset.bytes),
      })),
      trash: trash.map((item) => ({
        projectId: item.projectId,
        title: item.title,
        trashRevision: item.trashRevision,
      })),
    };
  });
}

function dumpState(state) {
  return {
    projects: state.projects.map((project) => ({
      projectId: project.projectId,
      documentId: project.documentId,
      title: project.title,
      storageRevision: project.storageRevision,
      documentRevision: project.documentRevision,
      documentJsonSha256: sha256(Buffer.from(project.documentJson, "utf8")),
      nodeCount: project.document.manifest.pages[0]?.nodes?.length ?? 0,
      tokenCount: project.document.tokens?.length ?? 0,
      componentCount: project.document.components?.length ?? 0,
      assetRefs: [
        ...new Set(
          (project.document.manifest.pages ?? [])
            .flatMap((page) => page.nodes ?? [])
            .map((node) => node.asset_ref)
            .filter(Boolean),
        ),
      ],
    })),
    assets: state.assets.map((asset) => ({
      assetKey: asset.assetKey,
      projectId: asset.projectId,
      sha256: asset.sha256,
      computedSha256: sha256(Buffer.from(asset.bytes)),
      byteSize: asset.byteSize,
      mimeType: asset.mimeType,
    })),
    trash: state.trash,
  };
}

const report = {
  schema: "layouthero-rs10-atomic-import-v1",
  task: "RS10",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  archive: {
    file: "docs/production-plan/evidence/RS07/rs07-roundtrip.lhproj",
    sha256: null,
    byteSize: null,
  },
  checks: [],
  network: { consoleErrors: [], pageErrors: [], failedUrls: [], externalRequests: [] },
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  assert.ok(fs.existsSync(archivePath), `missing ${archivePath}; run RS07 playwright first`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();
  const archiveBytes = fs.readFileSync(archivePath);
  report.archive.sha256 = sha256(archiveBytes);
  report.archive.byteSize = archiveBytes.length;

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-rs10-profile-"));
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

  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
  await page.getByText(/Nie masz jeszcze lokalnych projektów/i).waitFor();
  const input = page.getByLabel("Plik archiwum .lhproj", { selector: "input" });

  // First import.
  await input.setInputFiles(archivePath);
  await page.getByTestId("project-card").first().waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="project-card"]').length === 1,
  );
  // Second import of the same package.
  await input.setInputFiles(archivePath);
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="project-card"]').length === 2,
  );
  const afterDouble = await readDatabase(page);
  const afterDoubleDump = dumpState(afterDouble);
  assert.equal(afterDouble.projects.length, 2);
  assert.equal(afterDouble.assets.length, 2);
  assert.equal(afterDouble.trash.length, 0);
  const [firstProject, secondProject] = [...afterDouble.projects].sort((a, b) =>
    a.projectId.localeCompare(b.projectId),
  );
  assert.ok(firstProject && secondProject);
  assert.notEqual(firstProject.projectId, secondProject.projectId);
  assert.notEqual(firstProject.documentId, secondProject.documentId);
  const sourceAssetHashes = new Set(afterDouble.assets.map((asset) => asset.sha256));
  assert.equal(sourceAssetHashes.size, 1);
  for (const project of afterDouble.projects) {
    assert.equal(project.title, "RS07 Roundtrip");
    assert.ok(project.document.manifest.pages[0].nodes.length > 0);
    const ownAssets = afterDouble.assets.filter((asset) => asset.projectId === project.projectId);
    assert.equal(ownAssets.length, 1);
    assert.equal(ownAssets[0].assetKey, `${project.projectId}:${ownAssets[0].sha256}`);
    assert.equal(sha256(Buffer.from(ownAssets[0].bytes)), ownAssets[0].sha256);
    const refs = new Set(
      project.document.manifest.pages
        .flatMap((entry) => entry.nodes)
        .map((node) => node.asset_ref)
        .filter(Boolean),
    );
    assert.deepEqual(refs, new Set([ownAssets[0].sha256]));
  }
  const doubleScreenshot = "rs10-01-double-import.png";
  await page.screenshot({ path: path.join(screenshotsDir, doubleScreenshot) });
  report.checks.push({
    id: "double-import-separate-projects",
    status: "passed",
    projects: afterDoubleDump.projects,
    assets: afterDoubleDump.assets,
    screenshot: doubleScreenshot,
  });

  // Delete the first project; the second project and its asset must stay intact.
  const firstCard = page.locator(`[data-testid="project-card"][data-project-id="${firstProject.projectId}"]`);
  await firstCard.getByTestId("delete-project-button").click();
  await page.getByTestId("delete-confirm").click();
  await page.getByTestId("trash-item").waitFor();
  await page.getByTestId("delete-trash-button").click();
  await page.getByTestId("trash-delete-confirm").click();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="project-card"]').length === 1,
  );
  const afterDelete = await readDatabase(page);
  const afterDeleteDump = dumpState(afterDelete);
  assert.equal(afterDelete.projects.length, 1);
  assert.equal(afterDelete.projects[0].projectId, secondProject.projectId);
  assert.equal(afterDelete.assets.length, 1);
  assert.equal(afterDelete.assets[0].projectId, secondProject.projectId);
  assert.equal(afterDelete.trash.length, 0);
  assert.equal(sha256(Buffer.from(afterDelete.assets[0].bytes)), afterDelete.assets[0].sha256);

  // Open the remaining project and verify its layers after reload.
  await page
    .locator(`[data-testid="project-card"][data-project-id="${secondProject.projectId}"]`)
    .getByTestId("open-project-link")
    .click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name: "Design", exact: true })
    .click();
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor();
  await page.getByRole("treeitem").first().waitFor();
  const layersBeforeReload = await page
    .getByRole("treeitem")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
  await page.reload({ waitUntil: "networkidle" });
  await canvas.waitFor();
  await page.getByRole("treeitem").first().waitFor();
  const layersAfterReload = await page
    .getByRole("treeitem")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
  assert.deepEqual(layersAfterReload, layersBeforeReload);
  assert.ok(layersAfterReload.length > 0);
  const remainingScreenshot = "rs10-02-after-delete-first.png";
  await page.screenshot({ path: path.join(screenshotsDir, remainingScreenshot) });
  report.checks.push({
    id: "delete-first-keeps-second",
    status: "passed",
    remainingProjectId: secondProject.projectId,
    afterDelete: afterDeleteDump,
    layersBeforeReload,
    layersAfterReload,
    screenshot: remainingScreenshot,
  });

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
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
