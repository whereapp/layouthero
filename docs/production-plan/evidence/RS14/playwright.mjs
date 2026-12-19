import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs14-report.json");
const videoDir = path.join(here, "video");
const DB_NAME = "layouthero-checkpoints";

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found. Run pnpm install at workspace root.");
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
    const isStaticAsset =
      pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm" || pathname === "/sw.js";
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
  ok: false,
  task: "RS14 / M5-01 full offline session",
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId -> export .lhproj",
  account: "none (local project, no account or AI)",
  database: DB_NAME,
  browser: null,
  steps: [],
  requests: { onlineFirstRun: [], offlineRestart: [] },
  cache: null,
  limitations: [
    "Fonts are system fonts (the CSS uses no webfont files); the precache therefore covers HTML, JS, CSS and WASM.",
    "Video recording depends on Playwright ffmpeg availability in the local Chromium install.",
  ],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

function claimVideo(targetName) {
  if (!fs.existsSync(videoDir)) return null;
  const files = fs
    .readdirSync(videoDir)
    .filter((file) => file.endsWith(".webm"))
    .map((file) => ({ file, time: fs.statSync(path.join(videoDir, file)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  if (files.length === 0) return null;
  fs.renameSync(path.join(videoDir, files[0].file), path.join(here, targetName));
  for (const leftover of fs.readdirSync(videoDir)) {
    fs.rmSync(path.join(videoDir, leftover), { force: true });
  }
  fs.rmdirSync(videoDir);
  return targetName;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launchProfile(chromium, userDataDir, errors, options = {}) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
    recordVideo: options.recordVideo ? { dir: videoDir, size: { width: 1440, height: 900 } } : undefined,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachErrors(page, errors);
  return { context, page };
}

function attachErrors(page, errors) {
  page.on("pageerror", (err) => errors.pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) errors.failedUrls.push(`${res.status()} ${res.url()}`);
  });
}

function attachRequestLog(page, sink) {
  page.on("response", (res) => {
    const request = res.request();
    if (!res.url().startsWith("http")) return;
    sink.push({
      url: res.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      status: res.status(),
      fromServiceWorker: typeof res.fromServiceWorker === "function" ? res.fromServiceWorker() : null,
    });
  });
}

async function cacheInventory(page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const result = {};
    for (const name of names) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      result[name] = keys.map((request) => new URL(request.url).pathname).sort();
    }
    return result;
  });
}

async function readStoredProject(page, projectId) {
  return page.evaluate(
    async ({ dbName, projectId }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["projects"], "readonly");
          const get = tx.objectStore("projects").get(projectId);
          get.onsuccess = () => {
            const record = get.result;
            db.close();
            resolve(
              record
                ? {
                    storageRevision: record.storageRevision,
                    documentRevision: record.documentRevision,
                    bodyLength: record.documentJson.length,
                  }
                : null,
            );
          };
          get.onerror = () => {
            db.close();
            reject(get.error ?? new Error("read failed"));
          };
        };
      }),
    { dbName: DB_NAME, projectId },
  );
}

async function createProjectAndFrame(page) {
  await page.goto(`${report.serverUrl}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill("RS14 Offline");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name: "Design", exact: true })
    .click();
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor();
  const designUrl = page.url();
  const projectId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);

  await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
  return { designUrl, projectId };
}

async function run() {
  assert.ok(
    fs.existsSync(path.join(distDir, "index.html")),
    `missing ${distDir}/index.html (run pnpm --filter web run build first)`,
  );
  fs.mkdirSync(videoDir, { recursive: true });
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  report.serverUrl = server.url;
  const errors = { pageErrors: [], consoleErrors: [], failedUrls: [] };
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs14-"));
  const freshProfile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs14-fresh-"));
  let context = null;
  try {
    // 1. First online launch: service worker precaches the whole app shell.
    let launched = await launchProfile(chromium, profile, errors, { recordVideo: true });
    context = launched.context;
    report.browser = context.browser()?.version() ?? null;
    attachRequestLog(launched.page, report.requests.onlineFirstRun);
    await launched.page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await launched.page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await launched.page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const deadline = Date.now() + 10000;
      while (!navigator.serviceWorker.controller && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      while (Date.now() < deadline) {
        const names = await caches.keys();
        if (names.length > 0) {
          const cache = await caches.open(names[0]);
          const keys = await cache.keys();
          if (keys.some((request) => new URL(request.url).pathname === "/lh_adapter.wasm")) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    const metaVersion = await launched.page
      .locator('meta[name="lh-app-version"]')
      .getAttribute("content");
    const inventoryOnline = await cacheInventory(launched.page);
    const cacheName = Object.keys(inventoryOnline).find((name) => name.startsWith("layouthero-shell-"));
    assert.ok(cacheName, "versioned offline cache exists");
    assert.equal(cacheName, `layouthero-shell-${metaVersion}`);
    const cached = inventoryOnline[cacheName];
    for (const required of ["/index.html", "/lh_adapter.wasm"]) {
      assert.ok(cached.includes(required), `precache contains ${required}: ${JSON.stringify(cached)}`);
    }
    assert.ok(cached.some((entry) => entry.startsWith("/assets/") && entry.endsWith(".js")));
    assert.ok(cached.some((entry) => entry.startsWith("/assets/") && entry.endsWith(".css")));
    report.cache = { version: metaVersion, caches: inventoryOnline };
    recordStep("first-online-run-precache", {
      ok: true,
      expected: "service worker stores versioned shell, assets, and WASM after first successful online run",
      result: { version: metaVersion, cacheName, cachedFiles: cached },
    });

    // End the browser process; the same persistent profile is reused offline.
    const firstBrowser = context.browser();
    await context.close();
    assert.equal(firstBrowser?.isConnected() ?? false, false);
    const onlineVideo = claimVideo("rs14-online-precache.webm");
    report.video = { onlinePrecache: onlineVideo };
    context = null;
    await sleep(300);

    // 2. Restart with network disconnected; open, create, edit, export.
    launched = await launchProfile(chromium, profile, errors, { recordVideo: true });
    context = launched.context;
    await context.setOffline(true);
    attachRequestLog(launched.page, report.requests.offlineRestart);
    const created = await createProjectAndFrame(launched.page);
    const offlineResponses = report.requests.offlineRestart;
    assert.ok(offlineResponses.length > 0, "offline page made requests");
    const notFromWorker = offlineResponses.filter((entry) => !entry.fromServiceWorker);
    assert.deepEqual(
      notFromWorker,
      [],
      `all offline requests must come from the service worker: ${JSON.stringify(notFromWorker)}`,
    );
    const wasmRequests = offlineResponses.filter((entry) => new URL(entry.url).pathname === "/lh_adapter.wasm");
    assert.ok(wasmRequests.length > 0, "offline session loaded WASM");
    assert.ok(wasmRequests.every((entry) => new URL(entry.url).searchParams.get("v") === metaVersion));
    const stored = await readStoredProject(launched.page, created.projectId);
    assert.equal(stored?.storageRevision, 2);
    assert.equal(stored?.documentRevision, 2);
    recordStep("offline-restart-create-and-edit", {
      ok: true,
      expected: "after browser restart with network offline: shell opens from cache, project created and Frame 1 saved (revision 2)",
      result: {
        projectId: created.projectId,
        revision: 2,
        stored,
        wasmRequestUrls: wasmRequests.map((entry) => entry.url),
        requestsFromServiceWorker: offlineResponses.length,
      },
    });

    // Export .lhproj while still offline.
    const downloadPromise = launched.page.waitForEvent("download");
    await launched.page.getByRole("button", { name: "Export .lhproj", exact: true }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    const bytes = fs.readFileSync(downloadPath);
    assert.equal(download.suggestedFilename().endsWith(".lhproj"), true);
    assert.ok(bytes.length > 22, "downloaded archive is non-empty");
    // .lhproj is a length-prefixed entry container: uint32LE name length, name bytes, uint32LE data length, data.
    const entries = [];
    let offset = 0;
    while (offset + 4 <= bytes.length) {
      const nameLength = bytes.readUInt32LE(offset);
      offset += 4;
      const name = bytes.subarray(offset, offset + nameLength).toString("utf8");
      offset += nameLength;
      const dataLength = bytes.readUInt32LE(offset);
      offset += 4;
      const data = bytes.subarray(offset, offset + dataLength);
      offset += dataLength;
      entries.push({ name, length: dataLength, data });
    }
    assert.equal(offset, bytes.length, "archive parsed exactly to end");
    const entryNames = entries.map((entry) => entry.name);
    assert.ok(entryNames.includes("manifest.json"), `archive has manifest.json: ${entryNames}`);
    assert.ok(entryNames.includes("document.json"), `archive has document.json: ${entryNames}`);
    const manifest = JSON.parse(entries.find((entry) => entry.name === "manifest.json").data.toString("utf8"));
    const exportedDocument = JSON.parse(entries.find((entry) => entry.name === "document.json").data.toString("utf8"));
    assert.equal(exportedDocument.manifest.title, "RS14 Offline");
    assert.ok(
      exportedDocument.manifest.pages[0].nodes.some((node) => node.name === "Frame 1"),
      "exported document contains Frame 1",
    );
    await launched.page.getByText("Exported .lhproj archive", { exact: true }).waitFor();
    await launched.page.screenshot({ path: path.join(here, "rs14-offline-export.png") });
    fs.writeFileSync(path.join(here, "rs14-offline-export.lhproj"), bytes);
    recordStep("offline-export-lhproj", {
      ok: true,
      expected: "Export .lhproj downloads a valid length-prefixed archive containing manifest and document with Frame 1 while network is offline",
      result: {
        fileName: download.suggestedFilename(),
        byteLength: bytes.length,
        entryNames,
        archiveVersion: manifest.archive_version ?? manifest.version ?? null,
        documentTitle: exportedDocument.manifest.title,
        documentRevision: exportedDocument.manifest.revision,
        nodeNames: exportedDocument.manifest.pages[0].nodes.map((node) => node.name),
        artifact: "docs/production-plan/evidence/RS14/rs14-offline-export.lhproj",
        notice: "Exported .lhproj archive",
      },
    });
    await context.close();
    report.video = { ...(report.video ?? {}), offlineSession: claimVideo("rs14-offline-session.webm") };
    context = null;
    await sleep(300);

    // 3. Negative: first launch without offline support (no cache) explains requirements.
    const fresh = await launchProfile(chromium, freshProfile, errors);
    context = fresh.context;
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "serviceWorker", {
        get: () => undefined,
        configurable: true,
      });
    });
    await fresh.page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    const requirements = fresh.page.getByTestId("offline-requirements");
    await requirements.waitFor();
    const requirementText = await requirements.textContent();
    assert.match(requirementText ?? "", /service worker/);
    assert.match(requirementText ?? "", /Cache Storage/);
    assert.match(requirementText ?? "", /IndexedDB/);
    await fresh.page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    recordStep("first-launch-without-cache-explains-requirements", {
      ok: true,
      expected: "without a cache/service worker the app shows explicit offline requirements instead of an empty screen",
      result: {
        serviceWorkerAvailable: await fresh.page.evaluate(() => Boolean(navigator.serviceWorker)),
        requirementsText: requirementText,
        projectsHeadingVisible: true,
      },
    });
    await context.close();
    context = null;

    const unexpectedErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = errors.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    const misses = server.misses.filter((item) => item !== "/favicon.ico" && item !== "/favicon.svg");
    assert.deepEqual(misses, []);
    report.ok = true;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(freshProfile, { recursive: true, force: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

run().catch((error) => {
  report.ok = false;
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exit(1);
});
