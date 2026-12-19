// Local genuine-Chromium product proof for V4 M1-07.04.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-07.04/browser-smoke.mjs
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
const PREFERENCES_KEY = "layouthero:preferences-v1";
const sourceTitle = "Projekt M1-07.04";
const copyTitle = `${sourceTitle} (kopia)`;
const restoredTitle = `${copyTitle} (przywrócony)`;

fs.mkdirSync(screenshotsDir, { recursive: true });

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
  schema: "layouthero-m1-07.04-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran in the M1-07.04 working tree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  route:
    "/settings/preferences -> /projects -> /projects/new -> /p/:projectId/plan -> /projects -> /p/:projectId/design/overview -> /projects -> /projects/new -> /p/:projectId/plan -> /projects",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  wasmBytes: fs.existsSync(path.join(distDir, "lh_adapter.wasm"))
    ? fs.statSync(path.join(distDir, "lh_adapter.wasm")).size
    : 0,
  viewport: { width: 1440, height: 900 },
  account: "none",
  sourceTitle,
  copyTitle,
  restoredTitle,
  sourceProjectId: null,
  copyProjectId: null,
  occupierProjectId: null,
  preferencesRaw: null,
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "Clicks, typing and keyboard shortcuts use real Playwright input without force; default timeouts only except bounded IndexedDB/UI polling.",
  },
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

async function poll(check, message, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${message}${lastError ? `: ${String(lastError)}` : ""}`);
}

async function readProjectSnapshot(page, projectId) {
  return page.evaluate(
    async ({ dbName, projectId }) => {
      const requestToPromise = (request) =>
        new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
        });
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => resolve(request.result);
      });
      const version = db.version;
      const stores = Array.from(db.objectStoreNames);
      const tx = db.transaction(stores, "readonly");
      const done = new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("read transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("read transaction aborted"));
      });
      const [projects, checkpoints, assets, histories, journals, trash] = await Promise.all([
        requestToPromise(tx.objectStore("projects").getAll()),
        requestToPromise(tx.objectStore("checkpoints").getAll()),
        requestToPromise(tx.objectStore("assets").getAll()),
        requestToPromise(tx.objectStore("history").getAll()),
        requestToPromise(tx.objectStore("journal").getAll()),
        requestToPromise(tx.objectStore("trash").getAll()),
      ]);
      await done;
      db.close();

      const hex = (buffer) =>
        Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const hashText = async (text) =>
        hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
      const hashBytes = async (value) => {
        let bytes;
        if (value instanceof Uint8Array) bytes = value;
        else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
        else if (ArrayBuffer.isView(value)) {
          bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        } else if (Array.isArray(value)) bytes = Uint8Array.from(value);
        else return null;
        return hex(await crypto.subtle.digest("SHA-256", bytes));
      };
      const summarizeProject = async (record) => {
        if (!record) return null;
        const document = JSON.parse(record.documentJson);
        const refs = new Set();
        const nodeIds = [];
        const nodeNames = [];
        const addNodes = (nodes) => {
          for (const node of nodes ?? []) {
            if (typeof node.asset_ref === "string" && node.asset_ref) refs.add(node.asset_ref);
            nodeIds.push(node.id);
            nodeNames.push(node.name);
          }
        };
        for (const page of document.manifest.pages ?? []) addNodes(page.nodes);
        for (const component of document.components ?? []) addNodes(component.nodes);
        return {
          projectId: record.projectId,
          documentId: record.documentId,
          title: record.title,
          storageRevision: record.storageRevision,
          documentRevision: record.documentRevision,
          writerTabId: record.writerTabId,
          recordHash: await hashText(JSON.stringify(record)),
          document: {
            projectId: document.manifest.project_id,
            documentId: document.manifest.document_id,
            title: document.manifest.title,
            revision: document.manifest.revision,
            artworkTheme: document.manifest.artwork_theme ?? null,
            nodeIds,
            nodeNames,
            assetRefs: Array.from(refs).sort(),
          },
        };
      };
      const summarizeAsset = async (asset) => ({
        assetKey: asset.assetKey,
        projectId: asset.projectId,
        sha256: asset.sha256,
        mimeType: asset.mimeType,
        byteSize: asset.byteSize,
        width: asset.width,
        height: asset.height,
        license: asset.license,
        source: asset.source,
        bytesHash: await hashBytes(asset.bytes),
      });
      const recordByProject = (records, field) =>
        records.find((record) => record && record[field] === projectId) ?? null;

      const projectRecord = recordByProject(projects, "projectId");
      const checkpointRecords = checkpoints
        .filter((checkpoint) => checkpoint.projectId === projectId)
        .sort((a, b) => a.checkpointKey.localeCompare(b.checkpointKey));
      const assetRecords = assets
        .filter(
          (asset) =>
            asset.projectId === projectId || asset.assetKey?.startsWith(`${projectId}:`),
        )
        .sort((a, b) => a.assetKey.localeCompare(b.assetKey));
      const historyRecord = recordByProject(histories, "projectId");
      const journalRecord = recordByProject(journals, "projectId");
      const trashEntry = recordByProject(trash, "projectId");
      let journalBaseDocumentTitle = null;
      let journalBaseDocumentTheme = null;
      try {
        const baseManifest =
          journalRecord && typeof journalRecord.baseDocumentJson === "string"
            ? JSON.parse(journalRecord.baseDocumentJson).manifest
            : null;
        journalBaseDocumentTitle = baseManifest?.title ?? null;
        journalBaseDocumentTheme = baseManifest?.artwork_theme ?? null;
      } catch {
        journalBaseDocumentTitle = null;
        journalBaseDocumentTheme = null;
      }
      const journalSummary = journalRecord
        ? {
            journalKey: journalRecord.journalKey,
            projectId: journalRecord.projectId,
            schemaVersion: journalRecord.schemaVersion,
            storageRevision: journalRecord.storageRevision,
            baseStorageRevision: journalRecord.baseStorageRevision,
            baseDocumentRevision: journalRecord.baseDocumentRevision,
            baseDocumentTitle: journalBaseDocumentTitle,
            baseDocumentTheme: journalBaseDocumentTheme,
            entryCount: Array.isArray(journalRecord.entries) ? journalRecord.entries.length : null,
            entryOrders: Array.isArray(journalRecord.entries)
              ? journalRecord.entries.map((entry) => entry.order)
              : [],
            baseDocumentMatchesProject:
              projectRecord && typeof journalRecord.baseDocumentJson === "string"
                ? journalRecord.baseDocumentJson === projectRecord.documentJson
                : null,
          }
        : null;

      return {
        dbVersion: version,
        stores,
        projectKeys: projects.map((record) => record.projectId).sort(),
        trashKeys: trash.map((record) => record.projectId).sort(),
        project: await summarizeProject(projectRecord),
        assets: await Promise.all(assetRecords.map(summarizeAsset)),
        checkpoints: await Promise.all(
          checkpointRecords.map(async (checkpoint) => ({
            checkpointKey: checkpoint.checkpointKey,
            storageRevision: checkpoint.storageRevision,
            documentRevision: checkpoint.documentRevision,
            writerTabId: checkpoint.writerTabId,
            recordHash: await hashText(JSON.stringify(checkpoint)),
          })),
        ),
        historyHash: historyRecord ? await hashText(JSON.stringify(historyRecord)) : null,
        journalHash: journalRecord ? await hashText(JSON.stringify(journalRecord)) : null,
        journal: journalSummary,
        trashEntry: trashEntry
          ? {
              projectId: trashEntry.projectId,
              title: trashEntry.title,
              deletedAt: trashEntry.deletedAt,
              trashRevision: trashEntry.trashRevision,
              storageRevision: trashEntry.storageRevision,
              documentRevision: trashEntry.documentRevision,
              projectRecordHash: await hashText(JSON.stringify(trashEntry.project)),
              checkpointKeys: (trashEntry.checkpoints ?? []).map((item) => item.checkpointKey),
              assetKeys: (trashEntry.assets ?? []).map((item) => item.assetKey),
              assetBytesHashes: await Promise.all(
                (trashEntry.assets ?? []).map(async (asset) => ({
                  sha256: asset.sha256,
                  bytesHash: await hashBytes(asset.bytes),
                })),
              ),
              hasHistory: trashEntry.history !== null,
              hasJournal: trashEntry.journal !== null,
              journal: trashEntry.journal
                ? {
                    storageRevision: trashEntry.journal.storageRevision,
                    baseStorageRevision: trashEntry.journal.baseStorageRevision,
                    baseDocumentRevision: trashEntry.journal.baseDocumentRevision,
                    entryCount: Array.isArray(trashEntry.journal.entries)
                      ? trashEntry.journal.entries.length
                      : null,
                  }
                : null,
            }
          : null,
      };
    },
    { dbName: DB_NAME, projectId },
  );
}

function sourceData(snapshot) {
  return {
    project: snapshot.project,
    assets: snapshot.assets,
    checkpoints: snapshot.checkpoints,
    historyHash: snapshot.historyHash,
    journalHash: snapshot.journalHash,
    journal: snapshot.journal,
  };
}

const errors = {
  externalRequests: [],
  consoleErrors: [],
  pageErrors: [],
  failedUrls: [],
};
const routes = [];

let server = null;
let context = null;
let profile = null;

try {
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  const chromePath = findChrome();
  report.chromiumPath = chromePath;
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir, encoding: "utf8" }).trim();
  report.branch = execFileSync("git", ["branch", "--show-current"], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  server = await startAppServer();
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-m1-07-04-"));
  context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath,
    headless: true,
    viewport: report.viewport,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachPageTracking(page, server.url, errors, routes);
  report.chromium = context.browser()?.version() ?? null;
  recordStep("chromium-launch", {
    version: report.chromium,
    profile: "fresh persistent profile",
    dbVersionExpected: 5,
  });

  async function shot(file, resetScroll = true) {
    if (resetScroll) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    const target = path.join(screenshotsDir, file);
    await page.screenshot({ path: target, fullPage: false });
    const rel = `screenshots/${file}`;
    report.screenshots.push(rel);
    return rel;
  }

  async function backToProjects() {
    await page
      .getByRole("navigation", { name: "Project navigation" })
      .getByRole("link", { name: "All projects" })
      .click();
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await page.getByTestId("projects-trash").waitFor();
  }

  async function readPreferences() {
    return page.evaluate((key) => window.localStorage.getItem(key), PREFERENCES_KEY);
  }

  // 0. Change real app preferences through the Settings UI before any project mutations.
  await page.goto(`${server.url}/settings/preferences`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Preferences", exact: true }).waitFor();
  await page.getByRole("button", { name: "Change theme", exact: true }).click();
  await page.getByTestId("preferences-status").filter({ hasText: "Motyw: dark." }).waitFor();
  await page.getByRole("button", { name: "Change density", exact: true }).click();
  await page.getByTestId("preferences-status").filter({ hasText: "Gęstość: compact." }).waitFor();
  await page.locator("body.dark").waitFor();
  const preferencesBefore = await readPreferences();
  assert.ok(preferencesBefore, "preferences should persist in localStorage");
  assert.deepEqual(JSON.parse(preferencesBefore), { theme: "dark", density: "compact" });
  report.preferencesRaw = preferencesBefore;
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByText("Nie masz jeszcze lokalnych projektów.").waitFor();
  await page.getByTestId("projects-trash-empty").waitFor();

  // 1. Create a source project from the real UI starter kit (one referenced SVG asset).
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByTestId("starter-option-kit-saas").click();
  await page.getByLabel("Nazwa projektu").fill(sourceTitle);
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  const sourceId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  report.sourceProjectId = sourceId;
  await backToProjects();
  const sourceCard = page.locator(`article[data-testid="project-card"][data-project-id="${sourceId}"]`);
  await sourceCard.waitFor();
  await sourceCard.locator('[data-testid="project-title"]').filter({ hasText: sourceTitle }).waitFor();
  await poll(
    async () => (await readProjectSnapshot(page, sourceId)).project !== null,
    "source project was not persisted",
  );
  let sourceBefore = await readProjectSnapshot(page, sourceId);
  assert.equal(sourceBefore.dbVersion, 5);
  assert.deepEqual(
    [...sourceBefore.stores].sort(),
    ["assets", "checkpoints", "history", "journal", "projects", "trash"],
  );
  assert.ok(sourceBefore.assets.length >= 1, "starter kit should store at least one referenced asset");
  assert.ok(sourceBefore.project.document.assetRefs.length >= 1, "starter kit document should reference an asset");
  assert.equal(sourceBefore.project.title, sourceTitle);
  assert.equal(sourceBefore.project.storageRevision, 1);
  assert.equal(sourceBefore.project.documentRevision, 1);
  const sourceShot = await shot("01-projects-source.png");
  recordStep("create-source-project-with-asset", {
    expected:
      "real UI creates a version-5 IndexedDB project with a referenced SVG asset and an initial dark app preference",
    sourceProjectId: sourceId,
    documentId: sourceBefore.project.documentId,
    dbVersion: sourceBefore.dbVersion,
    stores: sourceBefore.stores,
    assetCount: sourceBefore.assets.length,
    assetRefs: sourceBefore.project.document.assetRefs,
    nodeCount: sourceBefore.project.document.nodeNames.length,
    artworkTheme: sourceBefore.project.document.artworkTheme,
    preferencesRaw: preferencesBefore,
    screenshot: sourceShot,
  });

  // 1b. Save the existing artwork theme project setting through the real Projects settings drawer.
  await sourceCard.getByTestId("project-settings-button").click();
  const sourceSettingsDialog = page.getByRole("dialog", { name: "Ustawienia projektu" });
  await sourceSettingsDialog.waitFor();
  const sourceSettingsTitleInput = sourceSettingsDialog.getByTestId("project-settings-title");
  await poll(
    async () => sourceSettingsTitleInput.evaluate((element) => element === document.activeElement),
    "project settings title input did not receive focus",
  );
  assert.equal(await sourceSettingsTitleInput.inputValue(), sourceTitle);
  assert.equal(
    await sourceSettingsDialog.getByTestId("project-settings-theme").inputValue(),
    "light",
  );
  await sourceSettingsDialog.getByTestId("project-settings-theme").selectOption("dark");
  const sourceSettingsShot = await shot("01b-project-settings-drawer.png");
  await sourceSettingsDialog.getByTestId("project-settings-save").click();
  await sourceSettingsDialog.waitFor({ state: "detached" });
  await poll(async () => {
    const snapshot = await readProjectSnapshot(page, sourceId);
    return (
      snapshot.project?.storageRevision === 2 &&
      snapshot.project?.documentRevision === 2 &&
      snapshot.project?.document.artworkTheme === "dark" &&
      snapshot.journal?.storageRevision === 2 &&
      snapshot.journal?.entryCount === 1
    );
  }, "source project artwork theme setting was not saved");
  sourceBefore = await readProjectSnapshot(page, sourceId);
  assert.equal(sourceBefore.project.title, sourceTitle);
  assert.equal(sourceBefore.project.storageRevision, 2);
  assert.equal(sourceBefore.project.documentRevision, 2);
  assert.equal(sourceBefore.project.document.artworkTheme, "dark");
  assert.equal(sourceBefore.journal?.storageRevision, 2);
  assert.equal(sourceBefore.journal?.baseStorageRevision, 1);
  assert.equal(sourceBefore.journal?.baseDocumentRevision, 1);
  assert.equal(sourceBefore.journal?.entryCount, 1);
  assert.equal(sourceBefore.journal?.baseDocumentMatchesProject, false);
  assert.equal(await readPreferences(), preferencesBefore);
  assert.equal(await page.locator("body.dark").count(), 1);
  recordStep("save-source-artwork-theme-in-project-settings-drawer", {
    expected:
      "Ustawienia projektu exposes the existing project title and artwork_theme; saving dark artwork theme bumps revisions and appends a coherent journal entry while leaving global chrome preferences untouched",
    sourceProjectId: sourceId,
    title: sourceBefore.project.document.title,
    artworkTheme: sourceBefore.project.document.artworkTheme,
    storageRevision: sourceBefore.project.storageRevision,
    documentRevision: sourceBefore.project.documentRevision,
    journal: sourceBefore.journal,
    preferencesUnchanged: true,
    screenshot: sourceSettingsShot,
  });

  // 2. Duplicate from the Projects UI: keyboard Escape cancels, then confirm creates an isolated copy.
  await sourceCard.getByTestId("duplicate-project-button").click();
  const duplicateDialog = page.getByRole("dialog", { name: "Duplikuj projekt" });
  await duplicateDialog.waitFor();
  const duplicateInput = page.getByTestId("duplicate-dialog-input");
  assert.equal(await duplicateInput.inputValue(), copyTitle);
  assert.equal(
    await duplicateInput.evaluate((element) => element === document.activeElement),
    true,
    "duplicate dialog input should receive focus",
  );
  await page.keyboard.press("Escape");
  await duplicateDialog.waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("project-card").count(), 1);

  await sourceCard.getByTestId("duplicate-project-button").click();
  await duplicateDialog.waitFor();
  await page.getByTestId("duplicate-dialog-save").click();
  await duplicateDialog.waitFor({ state: "detached" });
  await poll(
    async () => (await page.getByTestId("project-card").count()) === 2,
    "duplicated project card did not appear",
  );
  const notice = await page.getByTestId("projects-notice").textContent();
  assert.match(notice ?? "", /Utworzono kopię „Projekt M1-07\.04 \(kopia\)”/);
  const copyCard = page
    .locator('article[data-testid="project-card"]')
    .filter({ hasText: copyTitle });
  await copyCard.waitFor();
  const copyId = await copyCard.getAttribute("data-project-id");
  assert.ok(copyId && copyId !== sourceId, "copy must have a new project id");
  report.copyProjectId = copyId;
  assert.equal(await copyCard.getAttribute("data-document-revision"), "1");
  assert.equal(await copyCard.getAttribute("data-storage-revision"), "1");

  const sourceAfterDuplicate = await readProjectSnapshot(page, sourceId);
  assert.deepEqual(sourceData(sourceAfterDuplicate), sourceData(sourceBefore));
  const copyAfterDuplicate = await readProjectSnapshot(page, copyId);
  assert.ok(copyAfterDuplicate.project, "copy must exist in IndexedDB");
  assert.notEqual(copyAfterDuplicate.project.projectId, sourceBefore.project.projectId);
  assert.notEqual(copyAfterDuplicate.project.documentId, sourceBefore.project.documentId);
  assert.equal(copyAfterDuplicate.project.title, copyTitle);
  assert.equal(copyAfterDuplicate.project.storageRevision, 1);
  assert.equal(copyAfterDuplicate.project.documentRevision, 1);
  assert.deepEqual(copyAfterDuplicate.project.document.nodeIds, sourceBefore.project.document.nodeIds);
  assert.deepEqual(copyAfterDuplicate.project.document.nodeNames, sourceBefore.project.document.nodeNames);
  assert.deepEqual(
    copyAfterDuplicate.project.document.assetRefs,
    sourceBefore.project.document.assetRefs,
  );
  assert.equal(copyAfterDuplicate.project.document.artworkTheme, "dark");
  assert.equal(copyAfterDuplicate.historyHash, null);
  assert.equal(copyAfterDuplicate.journalHash, null);
  assert.equal(copyAfterDuplicate.checkpoints.length, 1);
  assert.equal(copyAfterDuplicate.checkpoints[0].checkpointKey, `${copyId}:1`);
  assert.ok(
    copyAfterDuplicate.assets.every((asset) => asset.assetKey.startsWith(`${copyId}:`)),
    "copied assets must use the new project id namespace",
  );
  const sourceAssetBySha = new Map(sourceBefore.assets.map((asset) => [asset.sha256, asset]));
  assert.equal(copyAfterDuplicate.assets.length, sourceBefore.assets.length);
  for (const asset of copyAfterDuplicate.assets) {
    const sourceAsset = sourceAssetBySha.get(asset.sha256);
    assert.ok(sourceAsset, "copy must preserve referenced asset sha256");
    assert.equal(asset.bytesHash, sourceAsset.bytesHash);
    assert.equal(asset.byteSize, sourceAsset.byteSize);
    assert.equal(asset.mimeType, sourceAsset.mimeType);
  }
  const preferencesAfterDuplicate = await readPreferences();
  assert.equal(preferencesAfterDuplicate, preferencesBefore);
  assert.equal(await page.locator("body.dark").count(), 1);
  const duplicateShot = await shot("02-projects-duplicated.png");
  recordStep("duplicate-from-ui-with-isolated-identity-and-assets", {
    expected:
      "Duplikuj opens an accessible dialog (Escape cancels); confirming creates a copy with new project/document ids, copied referenced asset bytes, no copied history/journal, and an untouched original plus app preferences",
    sourceProjectId: sourceId,
    copyProjectId: copyId,
    copyDocumentId: copyAfterDuplicate.project.documentId,
    copyTitle: copyAfterDuplicate.project.title,
    copyArtworkTheme: copyAfterDuplicate.project.document.artworkTheme,
    copiedAssets: copyAfterDuplicate.assets,
    sourceDataUnchanged: true,
    copyHasHistory: copyAfterDuplicate.historyHash !== null,
    copyHasJournal: copyAfterDuplicate.journalHash !== null,
    preferencesUnchanged: true,
    screenshot: duplicateShot,
  });

  // 2b. Commit one real editor batch on the copy so its trash snapshot carries a journal.
  await page.goto(`${server.url}/p/${encodeURIComponent(copyId)}/design/overview`, {
    waitUntil: "networkidle",
  });
  const copyCanvas = page.getByRole("application", { name: "Design canvas" });
  await copyCanvas.waitFor();
  const frameButton = page.getByRole("button", { name: "Frame (F)", exact: true });
  await frameButton.click();
  await poll(
    async () => (await frameButton.getAttribute("aria-pressed")) === "true",
    "copy frame tool was not selected",
  );
  await copyCanvas.focus();
  await page.keyboard.press("Enter");
  const copyNodeIdsBeforeEdit = copyAfterDuplicate.project.document.nodeIds;
  await poll(
    async () =>
      (await readProjectSnapshot(page, copyId)).project?.document.nodeIds.length ===
      copyNodeIdsBeforeEdit.length + 1,
    "copy editor frame was not created",
  );
  const copySaveButton = page.getByRole("button", { name: "Zapisz", exact: true });
  await poll(
    async () =>
      (await copySaveButton.isEnabled()) ||
      (await readProjectSnapshot(page, copyId)).project?.storageRevision === 2,
    "copy save action did not become available",
  );
  if (await copySaveButton.isEnabled()) await copySaveButton.click();
  await poll(async () => {
    const snapshot = await readProjectSnapshot(page, copyId);
    return (
      snapshot.project?.storageRevision === 2 &&
      snapshot.project?.documentRevision === 2 &&
      snapshot.journal?.entryCount === 1 &&
      snapshot.journal?.storageRevision === 2 &&
      snapshot.journal?.baseStorageRevision === 1 &&
      snapshot.journal?.baseDocumentRevision === 1
    );
  }, "copy editor batch was not saved into the journal");
  await backToProjects();
  const copyAfterEditor = await readProjectSnapshot(page, copyId);
  assert.equal(copyAfterEditor.checkpoints.length, 2);
  assert.equal(copyAfterEditor.journal?.entryCount, 1);
  assert.equal(copyAfterEditor.project?.document.artworkTheme, "dark");

  // 2c. Change only the copy's artwork theme through the Projects settings drawer.
  await copyCard.getByTestId("project-settings-button").click();
  const copySettingsDialog = page.getByRole("dialog", { name: "Ustawienia projektu" });
  await copySettingsDialog.waitFor();
  assert.equal(await copySettingsDialog.getByTestId("project-settings-title").inputValue(), copyTitle);
  assert.equal(
    await copySettingsDialog.getByTestId("project-settings-theme").inputValue(),
    "dark",
  );
  await copySettingsDialog.getByTestId("project-settings-theme").selectOption("light");
  const copySettingsShot = await shot("02b-copy-settings-drawer.png");
  await copySettingsDialog.getByTestId("project-settings-save").click();
  await copySettingsDialog.waitFor({ state: "detached" });
  await poll(async () => {
    const snapshot = await readProjectSnapshot(page, copyId);
    return (
      snapshot.project?.storageRevision === 3 &&
      snapshot.project?.documentRevision === 3 &&
      snapshot.project?.document.artworkTheme === "light" &&
      snapshot.journal?.storageRevision === 3 &&
      snapshot.journal?.entryCount === 2
    );
  }, "copy artwork theme setting was not saved");
  let copyBeforeTrash = await readProjectSnapshot(page, copyId);
  assert.equal(copyBeforeTrash.checkpoints.length, 3);
  assert.equal(copyBeforeTrash.journal?.entryCount, 2);
  assert.equal(copyBeforeTrash.journal?.storageRevision, 3);
  assert.equal(copyBeforeTrash.journal?.baseStorageRevision, 1);
  assert.equal(copyBeforeTrash.journal?.baseDocumentRevision, 1);
  assert.equal(copyBeforeTrash.journal?.baseDocumentMatchesProject, false);
  assert.equal(copyBeforeTrash.project.document.artworkTheme, "light");
  const sourceAfterCopySettings = await readProjectSnapshot(page, sourceId);
  assert.deepEqual(sourceData(sourceAfterCopySettings), sourceData(sourceBefore));
  assert.equal(sourceAfterCopySettings.project.document.artworkTheme, "dark");
  assert.equal(await readPreferences(), preferencesBefore);
  recordStep("edit-copy-artwork-theme-independently", {
    expected:
      "changing the copy's artwork theme through Ustawienia projektu appends a coherent journal entry and leaves the source project's dark artwork theme, data and assets byte-for-byte unchanged",
    copyProjectId: copyId,
    copyArtworkTheme: copyBeforeTrash.project.document.artworkTheme,
    sourceArtworkTheme: sourceAfterCopySettings.project.document.artworkTheme,
    copyRevisions: {
      storage: copyBeforeTrash.project.storageRevision,
      document: copyBeforeTrash.project.documentRevision,
    },
    copyJournal: copyBeforeTrash.journal,
    sourceDataUnchanged: true,
    preferencesUnchanged: true,
    screenshot: copySettingsShot,
  });

  // 3. Move the copy to restorable trash through the confirmation drawer.
  await copyCard.getByTestId("delete-project-button").click();
  const moveDialog = page.getByRole("dialog", { name: "Usuń projekt" });
  await moveDialog.waitFor();
  assert.equal(await page.getByTestId("project-card").count(), 2, "nothing moves before confirmation");
  await moveDialog.getByTestId("delete-confirm").click();
  await moveDialog.waitFor({ state: "detached" });
  await poll(
    async () =>
      (await page.getByTestId("project-card").count()) === 1 &&
      (await page.getByTestId("trash-item").count()) === 1,
    "copy did not move into restorable trash",
  );
  const trashItem = page.getByTestId("trash-item");
  assert.equal(await trashItem.getAttribute("data-project-id"), copyId);
  assert.equal(await trashItem.getByTestId("trash-title").textContent(), copyTitle);
  assert.equal(await page.getByTestId("projects-trash-empty").count(), 0);

  const sourceAfterTrash = await readProjectSnapshot(page, sourceId);
  assert.deepEqual(sourceData(sourceAfterTrash), sourceData(sourceBefore));
  const copyAfterTrash = await readProjectSnapshot(page, copyId);
  assert.equal(copyAfterTrash.project, null);
  assert.equal(copyAfterTrash.assets.length, 0);
  assert.equal(copyAfterTrash.checkpoints.length, 0);
  assert.equal(copyAfterTrash.historyHash, null);
  assert.equal(copyAfterTrash.journalHash, null);
  assert.deepEqual(copyAfterTrash.trashKeys, [copyId]);
  assert.ok(copyAfterTrash.trashEntry, "trash store must hold the moved snapshot");
  assert.equal(copyAfterTrash.trashEntry.title, copyTitle);
  assert.equal(copyAfterTrash.trashEntry.trashRevision, 1);
  assert.equal(copyAfterTrash.trashEntry.storageRevision, 3);
  assert.equal(copyAfterTrash.trashEntry.documentRevision, 3);
  assert.equal(copyAfterTrash.trashEntry.projectRecordHash, copyBeforeTrash.project.recordHash);
  assert.equal(copyAfterTrash.trashEntry.assetKeys.length, copyBeforeTrash.assets.length);
  assert.deepEqual([...copyAfterTrash.trashEntry.checkpointKeys].sort(), [
    `${copyId}:1`,
    `${copyId}:2`,
    `${copyId}:3`,
  ]);
  assert.equal(copyAfterTrash.trashEntry.hasJournal, true);
  assert.equal(copyAfterTrash.trashEntry.journal?.entryCount, 2);
  assert.equal(copyAfterTrash.trashEntry.journal?.storageRevision, 3);
  assert.equal(copyAfterTrash.trashEntry.journal?.baseStorageRevision, 1);
  assert.equal(copyAfterTrash.trashEntry.journal?.baseDocumentRevision, 1);
  assert.equal(await readPreferences(), preferencesBefore);
  const trashShot = await shot("03-copy-in-trash.png");

  // 4. Narrow-width sanity on the Projects + trash screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(narrowOverflow <= 1, `narrow layout overflows horizontally by ${narrowOverflow}px`);
  await page.getByTestId("projects-trash").scrollIntoViewIfNeeded();
  const narrowShot = await shot("04-trash-narrow-390.png", false);
  await page.setViewportSize(report.viewport);
  recordStep("move-copy-to-restorable-trash-and-check-narrow-layout", {
    expected:
      "confirmation moves the full copy snapshot atomically to IndexedDB trash, preserves original data/settings, and the projects/trash layout fits 390px",
    copyProjectId: copyId,
    trashEntry: copyAfterTrash.trashEntry,
    activeProjectKeys: copyAfterTrash.projectKeys,
    trashKeys: copyAfterTrash.trashKeys,
    sourceDataUnchanged: true,
    preferencesUnchanged: true,
    narrowOverflowPx: narrowOverflow,
    screenshots: [trashShot, narrowShot],
  });

  // 5. Occupy the trashed copy's name with another real UI project, then restore.
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill(copyTitle);
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  const occupierId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  report.occupierProjectId = occupierId;
  assert.notEqual(occupierId, copyId);
  assert.notEqual(occupierId, sourceId);
  await backToProjects();
  await poll(
    async () =>
      (await page.getByTestId("project-card").count()) === 2 &&
      (await page.getByTestId("trash-item").count()) === 1,
    "occupying active project or trash item missing",
  );
  const occupierCard = page.locator(
    `article[data-testid="project-card"][data-project-id="${occupierId}"]`,
  );
  await occupierCard.waitFor();
  await occupierCard.getByTestId("project-settings-button").click();
  const occupierSettingsDialog = page.getByRole("dialog", { name: "Ustawienia projektu" });
  await occupierSettingsDialog.waitFor();
  assert.equal(await occupierSettingsDialog.getByTestId("project-settings-title").inputValue(), copyTitle);
  assert.equal(
    await occupierSettingsDialog.getByTestId("project-settings-theme").inputValue(),
    "light",
  );
  await occupierSettingsDialog.getByTestId("project-settings-theme").selectOption("dark");
  const occupierSettingsShot = await shot("05a-occupier-settings-drawer.png");
  await occupierSettingsDialog.getByTestId("project-settings-save").click();
  await occupierSettingsDialog.waitFor({ state: "detached" });
  await poll(async () => {
    const snapshot = await readProjectSnapshot(page, occupierId);
    return (
      snapshot.project?.storageRevision === 2 &&
      snapshot.project?.documentRevision === 2 &&
      snapshot.project?.document.artworkTheme === "dark"
    );
  }, "occupier artwork theme setting was not saved");
  const occupierBefore = await readProjectSnapshot(page, occupierId);
  assert.equal(occupierBefore.project.title, copyTitle);
  assert.equal(occupierBefore.project.document.artworkTheme, "dark");
  assert.equal(occupierBefore.project.storageRevision, 2);
  assert.equal(occupierBefore.project.documentRevision, 2);
  assert.equal(occupierBefore.journal?.entryCount, 1);
  recordStep("save-occupier-artwork-theme", {
    expected:
      "the active occupier project can save its own dark artwork theme setting before the trashed copy is restored",
    occupierProjectId: occupierId,
    occupierArtworkTheme: occupierBefore.project.document.artworkTheme,
    storageRevision: occupierBefore.project.storageRevision,
    documentRevision: occupierBefore.project.documentRevision,
    screenshot: occupierSettingsShot,
  });
  const sourceBeforeRestore = await readProjectSnapshot(page, sourceId);
  assert.deepEqual(sourceData(sourceBeforeRestore), sourceData(sourceBefore));
  assert.equal(sourceBeforeRestore.project.document.artworkTheme, "dark");

  await page.getByTestId("trash-item").getByTestId("restore-trash-button").click();
  await poll(
    async () =>
      (await page.getByTestId("project-card").count()) === 3 &&
      (await page.getByTestId("trash-item").count()) === 0,
    "occupied-name restore did not finish",
  );
  const restoredNotice = await page.getByTestId("projects-notice").textContent();
  assert.match(restoredNotice ?? "", /Nazwa „Projekt M1-07\.04 \(kopia\)” była zajęta/);
  const restoredCard = page.locator(
    `article[data-testid="project-card"][data-project-id="${copyId}"]`,
  );
  await restoredCard.waitFor();
  assert.equal(await restoredCard.getByTestId("project-title").textContent(), restoredTitle);
  assert.equal(await restoredCard.getAttribute("data-storage-revision"), "4");
  assert.equal(await restoredCard.getAttribute("data-document-revision"), "4");

  const sourceAfterRestore = await readProjectSnapshot(page, sourceId);
  assert.deepEqual(sourceData(sourceAfterRestore), sourceData(sourceBefore));
  const occupierAfterRestore = await readProjectSnapshot(page, occupierId);
  assert.deepEqual(sourceData(occupierAfterRestore), sourceData(occupierBefore));
  const restoredSnapshot = await readProjectSnapshot(page, copyId);
  assert.ok(restoredSnapshot.project, "restored project must be active");
  assert.equal(restoredSnapshot.project.projectId, copyId);
  assert.equal(restoredSnapshot.project.title, restoredTitle);
  assert.equal(restoredSnapshot.project.document.title, restoredTitle);
  assert.equal(restoredSnapshot.project.storageRevision, 4);
  assert.equal(restoredSnapshot.project.documentRevision, 4);
  assert.equal(restoredSnapshot.project.document.artworkTheme, "light");
  assert.notEqual(
    restoredSnapshot.project.document.artworkTheme,
    occupierAfterRestore.project.document.artworkTheme,
  );
  assert.deepEqual(restoredSnapshot.project.document.nodeIds, copyBeforeTrash.project.document.nodeIds);
  assert.deepEqual(restoredSnapshot.project.document.nodeNames, copyBeforeTrash.project.document.nodeNames);
  assert.deepEqual(
    restoredSnapshot.project.document.assetRefs,
    copyBeforeTrash.project.document.assetRefs,
  );
  assert.equal(restoredSnapshot.assets.length, copyBeforeTrash.assets.length);
  for (const asset of restoredSnapshot.assets) {
    const originalAsset = copyBeforeTrash.assets.find((item) => item.sha256 === asset.sha256);
    assert.ok(originalAsset, "restored project must keep its copied assets");
    assert.equal(asset.bytesHash, originalAsset.bytesHash);
    assert.equal(asset.byteSize, originalAsset.byteSize);
  }
  assert.equal(restoredSnapshot.journal?.storageRevision, 4);
  assert.equal(restoredSnapshot.journal?.baseStorageRevision, 4);
  assert.equal(restoredSnapshot.journal?.baseDocumentRevision, 4);
  assert.equal(restoredSnapshot.journal?.baseDocumentTitle, restoredTitle);
  assert.equal(restoredSnapshot.journal?.baseDocumentTheme, "light");
  assert.equal(restoredSnapshot.journal?.entryCount, 0);
  assert.deepEqual(restoredSnapshot.journal?.entryOrders, []);
  assert.equal(restoredSnapshot.journal?.baseDocumentMatchesProject, true);
  assert.deepEqual(restoredSnapshot.trashKeys, []);
  assert.equal(await readPreferences(), preferencesBefore);
  const restoredShot = await shot("05-restored-occupied-name.png");
  recordStep("restore-at-occupied-name-without-overwriting", {
    expected:
      "restore succeeds when another active project already uses the name; the restored copy gets a unique title and preserved content/assets/artwork theme, while the occupier's and original project's settings, data and app preferences stay unchanged",
    copyProjectId: copyId,
    restoredTitle,
    restoredArtworkTheme: restoredSnapshot.project.document.artworkTheme,
    occupierProjectId: occupierId,
    occupierTitleAfter: occupierAfterRestore.project.title,
    occupierArtworkThemeAfter: occupierAfterRestore.project.document.artworkTheme,
    sourceArtworkThemeAfter: sourceAfterRestore.project.document.artworkTheme,
    storageRevision: restoredSnapshot.project.storageRevision,
    documentRevision: restoredSnapshot.project.documentRevision,
    restoredAssetCount: restoredSnapshot.assets.length,
    nodeNamesPreserved: restoredSnapshot.project.document.nodeNames,
    restoredJournal: restoredSnapshot.journal,
    originalAndOccupierUnchanged: true,
    preferencesUnchanged: true,
    screenshot: restoredShot,
  });

  // 6. Reload to verify durable persistence of the restored copy and preferences.
  await page.reload({ waitUntil: "networkidle" });
  await poll(
    async () =>
      (await page.getByTestId("project-card").count()) === 3 &&
      (await page.getByTestId("projects-trash-empty").count()) === 1,
    "reloaded Projects page did not show three active projects and empty trash",
  );
  const restoredCardReloaded = page.locator(
    `article[data-testid="project-card"][data-project-id="${copyId}"]`,
  );
  await restoredCardReloaded.waitFor();
  assert.equal(await restoredCardReloaded.getByTestId("project-title").textContent(), restoredTitle);
  const restoredAfterReload = await readProjectSnapshot(page, copyId);
  const sourceAfterReload = await readProjectSnapshot(page, sourceId);
  const occupierAfterReload = await readProjectSnapshot(page, occupierId);
  assert.deepEqual(sourceData(restoredAfterReload), sourceData(restoredSnapshot));
  assert.deepEqual(sourceData(sourceAfterReload), sourceData(sourceBefore));
  assert.deepEqual(sourceData(occupierAfterReload), sourceData(occupierBefore));
  assert.equal(await readPreferences(), preferencesBefore);
  assert.equal(await page.locator("body.dark").count(), 1);
  const reloadShot = await shot("06-restored-reloaded.png");
  await restoredCardReloaded.getByTestId("project-settings-button").click();
  const reloadedSettingsDialog = page.getByRole("dialog", { name: "Ustawienia projektu" });
  await reloadedSettingsDialog.waitFor();
  assert.equal(
    await reloadedSettingsDialog.getByTestId("project-settings-title").inputValue(),
    restoredTitle,
  );
  assert.equal(
    await reloadedSettingsDialog.getByTestId("project-settings-theme").inputValue(),
    "light",
  );
  const reloadedSettingsShot = await shot("06b-restored-settings-drawer.png");
  await reloadedSettingsDialog.getByTestId("project-settings-cancel").click();
  await reloadedSettingsDialog.waitFor({ state: "detached" });
  assert.deepEqual(
    sourceData(await readProjectSnapshot(page, copyId)),
    sourceData(restoredSnapshot),
  );
  recordStep("reload-persists-restored-copy-and-settings", {
    expected:
      "full page reload keeps the restored copy with unique title, preserved artwork theme, assets and revisions; the real settings drawer reopens with the restored values, while original/occupier data/settings and global chrome preferences stay unchanged",
    copyProjectId: copyId,
    restoredTitle,
    restoredArtworkTheme: "light",
    sourceArtworkTheme: "dark",
    occupierArtworkTheme: "dark",
    restoredSettingsDrawerVerified: true,
    preferencesUnchanged: true,
    screenshots: [reloadShot, reloadedSettingsShot],
  });

  // 7. Permanent deletion from trash requires explicit confirmation and removes only the trashed copy.
  await restoredCardReloaded.getByTestId("delete-project-button").click();
  const moveRestoredDialog = page.getByRole("dialog", { name: "Usuń projekt" });
  await moveRestoredDialog.waitFor();
  await moveRestoredDialog.getByTestId("delete-confirm").click();
  await moveRestoredDialog.waitFor({ state: "detached" });
  await poll(
    async () =>
      (await page.getByTestId("project-card").count()) === 2 &&
      (await page.getByTestId("trash-item").count()) === 1,
    "restored copy did not move to trash",
  );
  await page.getByTestId("delete-trash-button").click();
  const permanentDialog = page.getByRole("dialog", { name: "Usuń bezpowrotnie z kosza" });
  await permanentDialog.waitFor();
  await permanentDialog.getByTestId("trash-delete-cancel").click();
  await permanentDialog.waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("trash-item").count(), 1);
  await page.getByTestId("delete-trash-button").click();
  await permanentDialog.waitFor();
  await permanentDialog.getByTestId("trash-delete-confirm").click();
  await permanentDialog.waitFor({ state: "detached" });
  await poll(
    async () =>
      (await page.getByTestId("trash-item").count()) === 0 &&
      (await page.getByTestId("projects-trash-empty").count()) === 1,
    "permanent trash delete did not empty the trash item",
  );
  assert.equal(await page.getByTestId("project-card").count(), 2);
  const copyAfterPermanentDelete = await readProjectSnapshot(page, copyId);
  assert.equal(copyAfterPermanentDelete.project, null);
  assert.equal(copyAfterPermanentDelete.trashEntry, null);
  assert.deepEqual(copyAfterPermanentDelete.projectKeys, [occupierId, sourceId].sort());
  assert.deepEqual(
    sourceData(await readProjectSnapshot(page, sourceId)),
    sourceData(sourceBefore),
  );
  assert.deepEqual(
    sourceData(await readProjectSnapshot(page, occupierId)),
    sourceData(occupierBefore),
  );
  assert.equal(await readPreferences(), preferencesBefore);
  const permanentShot = await shot("07-permanent-delete-empty-trash.png");
  recordStep("permanent-delete-from-trash-only-after-confirmation", {
    expected:
      "cancel keeps the trash entry; confirming permanent delete removes only the trashed copy and leaves both active projects and app settings intact",
    deletedProjectId: copyId,
    remainingActiveProjectIds: copyAfterPermanentDelete.projectKeys,
    trashEmpty: true,
    preferencesUnchanged: true,
    screenshot: permanentShot,
  });

  report.network = {
    externalRequests: errors.externalRequests.slice(),
    consoleErrors: errors.consoleErrors.slice(),
    pageErrors: errors.pageErrors.slice(),
    failedUrls: errors.failedUrls.slice(),
  };
  assert.deepEqual(report.network.externalRequests, []);
  assert.deepEqual(report.network.consoleErrors, []);
  assert.deepEqual(report.network.pageErrors, []);
  assert.deepEqual(report.network.failedUrls, []);
  report.serverMisses = server.misses.slice();
  assert.deepEqual(report.serverMisses, []);
  report.routeObserved = routes.slice();
  report.ok = true;
} catch (error) {
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  report.network = {
    externalRequests: errors.externalRequests.slice(),
    consoleErrors: errors.consoleErrors.slice(),
    pageErrors: errors.pageErrors.slice(),
    failedUrls: errors.failedUrls.slice(),
  };
  report.routeObserved = routes.slice();
  if (server) report.serverMisses = server.misses.slice();
} finally {
  report.finishedAt = new Date().toISOString();
  try {
    if (context) await context.close();
  } catch {
    // ignore cleanup errors
  }
  if (server) {
    try {
      await server.close();
    } catch {
      // ignore cleanup errors
    }
  }
  if (profile) {
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
}

if (!report.ok) {
  console.error(report.error ?? "M1-07.04 browser proof failed");
  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify(
      {
        ok: true,
        chromium: report.chromium,
        steps: report.steps.length,
        screenshots: report.screenshots,
        report: reportPath,
      },
      null,
      2,
    ),
  );
}
