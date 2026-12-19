import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "restart-report.json");
const DB_NAME = "layouthero-checkpoints";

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
  throw new Error("playwright package not found. Set PLAYWRIGHT_PATH or run pnpm install at workspace root.");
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
    if (pathname === "/__rs03_seed.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<!doctype html><meta charset=\"utf-8\"><title>RS03 legacy seed</title>");
      return;
    }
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
  task: "RS03 / M1-10 persistent undo/redo across Chromium process restart",
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId; visible Historia/Cofnij/Ponów controls",
  account: "none (local project, no account or AI)",
  database: DB_NAME,
  chromium: null,
  steps: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

function attachPageErrors(page, errors) {
  page.on("pageerror", (err) => errors.pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) errors.failedUrls.push(`${res.status()} ${res.url()}`);
  });
}

async function launchProfile(chromium, userDataDir, errors) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachPageErrors(page, errors);
  return { context, page };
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
          const tx = db.transaction(["projects", "history"], "readonly");
          let project = null;
          let history = null;
          const projectRequest = tx.objectStore("projects").get(projectId);
          const historyRequest = tx.objectStore("history").get(projectId);
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          historyRequest.onsuccess = () => {
            history = historyRequest.result ?? null;
          };
          tx.oncomplete = () => {
            db.close();
            resolve({ version, stores, project, history });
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
  const summarizeEntry = (entry) => ({
    targetRevision: entry.targetRevision,
    documentRevision: JSON.parse(entry.documentJson).manifest.revision,
    changedIds: Array.isArray(entry.changedIds) ? entry.changedIds.length : 0,
  });
  return {
    dbVersion: state.version,
    stores: state.stores,
    storageRevision: state.project?.storageRevision ?? null,
    documentRevision: documentJson?.manifest.revision ?? null,
    nodeNames: documentJson?.manifest.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
    history: state.history
      ? {
          schemaVersion: state.history.schemaVersion,
          storageRevision: state.history.storageRevision,
          past: state.history.past.map(summarizeEntry),
          future: state.history.future.map(summarizeEntry),
        }
      : null,
  };
}

async function waitStored(page, projectId, predicate, label) {
  const deadline = Date.now() + 10_000;
  let last = null;
  while (Date.now() < deadline) {
    last = await readStoredState(page, projectId);
    const summary = summarizeStoredState(last);
    if (predicate(summary)) return summary;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for stored state: ${label}; last=${JSON.stringify(summarizeStoredState(last))}`);
}

async function createProjectWithFrame(page, serverUrl, title) {
  await page.goto(`${serverUrl}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill(title);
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
  assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);

  await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
  assert.equal(await revision(page), 2);
  return { designUrl, projectId };
}

async function run() {
  assert.ok(
    fs.existsSync(path.join(distDir, "index.html")),
    `missing ${distDir}/index.html (run pnpm --filter web run build first)`,
  );
  const playwrightPath = findPlaywright();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const errors = { pageErrors: [], consoleErrors: [], failedUrls: [] };
  const normalProfile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs03-normal-"));
  const legacyProfile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs03-legacy-"));
  let context = null;
  try {
    // --- Normal project: A -> B, real close, reopen B, undo to A, redo B ---
    let launched = await launchProfile(chromium, normalProfile, errors);
    context = launched.context;
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { ok: true, version: report.chromium });

    const created = await createProjectWithFrame(launched.page, server.url, "RS03 Restart");
    const initialStored = await waitStored(
      launched.page,
      created.projectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.history?.storageRevision === 2 &&
        state.history.past.length === 1 &&
        state.history.future.length === 0 &&
        state.nodeNames.includes("Frame 1"),
      "normal revision 2 saved with persistent past history",
    );
    assert.equal(await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(), false);
    await launched.page.getByRole("button", { name: "Historia", exact: true }).click();
    assert.equal(
      await launched.page.getByText(/Historia sprzed ponownego otwarcia/).count(),
      0,
      "normal project with saved history must not show the legacy boundary",
    );
    await launched.page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    assert.match(await launched.page.getByText("Zapisano lokalnie", { exact: true }).textContent(), /Zapisano lokalnie/);
    recordStep("normal-edit-a-to-b-and-save", {
      ok: true,
      projectId: created.projectId,
      expected: "document A (revision 1) -> B with Frame 1 (revision 2); history past=1 saved in same record revision",
      result: summarizeStoredState(await readStoredState(launched.page, created.projectId)),
      objectStores: initialStored.stores,
    });

    // Close the whole persistent Chromium context, ending the browser process.
    const firstBrowser = context.browser();
    await context.close();
    assert.equal(firstBrowser?.isConnected() ?? false, false);
    context = null;
    await sleep(300);
    recordStep("normal-browser-close", {
      ok: true,
      expected: "persistent Chromium context closes and ends the first browser process",
      result: { firstProcessConnected: false, profileReused: true },
    });

    launched = await launchProfile(chromium, normalProfile, errors);
    context = launched.context;
    await launched.page.goto(created.designUrl, { waitUntil: "networkidle" });
    await launched.page.getByRole("application", { name: "Design canvas" }).waitFor();
    await launched.page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(launched.page), 2);
    assert.equal(await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(), false);
    assert.equal(await launched.page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    await launched.page.getByRole("button", { name: "Historia", exact: true }).click();
    assert.equal(
      await launched.page.getByText("Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.").count(),
      0,
    );
    await launched.page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    const reopenedState = summarizeStoredState(await readStoredState(launched.page, created.projectId));
    recordStep("normal-reopen-after-process-restart", {
      ok: true,
      expected: "open same project route after process restart: B at revision 2, Frame 1 visible, Cofnij enabled, Ponów disabled, no legacy boundary",
      result: {
        revision: await revision(launched.page),
        undoDisabled: await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(),
        redoDisabled: await launched.page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(),
        legacyBoundaryVisible: false,
        stored: reopenedState,
      },
    });

    await launched.page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await launched.page.getByText("Cofnięto. Nowa rewizja 3.").waitFor();
    await launched.page.getByText("No layers on this page.").waitFor();
    assert.equal(await revision(launched.page), 3);
    assert.equal(await launched.page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const undoneStored = await waitStored(
      launched.page,
      created.projectId,
      (state) =>
        state.storageRevision === 3 &&
        state.documentRevision === 3 &&
        state.nodeNames.length === 0 &&
        state.history?.storageRevision === 3 &&
        state.history.past.length === 0 &&
        state.history.future.length === 1 &&
        state.history.future[0]?.targetRevision === 2 &&
        state.history.future[0]?.documentRevision === 2,
      "undo to A saved as revision 3 with redo B in future",
    );
    recordStep("normal-undo-to-a", {
      ok: true,
      expected: "Cofnij after restart restores content A as new revision 3 and saves future history for B",
      result: undoneStored,
    });

    await launched.page.getByRole("button", { name: "Ponów", exact: true }).click();
    await launched.page.getByText("Ponowiono. Nowa rewizja 4.").waitFor();
    await launched.page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(launched.page), 4);
    const redoneStored = await waitStored(
      launched.page,
      created.projectId,
      (state) =>
        state.storageRevision === 4 &&
        state.documentRevision === 4 &&
        state.nodeNames.includes("Frame 1") &&
        state.history?.storageRevision === 4 &&
        state.history.past.length === 1 &&
        state.history.future.length === 0,
      "redo B saved as revision 4 with past history",
    );
    recordStep("normal-redo-b", {
      ok: true,
      expected: "Ponów restores content B as new revision 4 and saves the updated history cursor",
      result: redoneStored,
    });

    // Restart again after redo to confirm the final state and history survive too.
    const secondBrowser = context.browser();
    await context.close();
    assert.equal(secondBrowser?.isConnected() ?? false, false);
    context = null;
    await sleep(300);
    launched = await launchProfile(chromium, normalProfile, errors);
    context = launched.context;
    await launched.page.goto(created.designUrl, { waitUntil: "networkidle" });
    await launched.page.getByRole("application", { name: "Design canvas" }).waitFor();
    await launched.page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(launched.page), 4);
    assert.equal(await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(), false);
    assert.equal(await launched.page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    recordStep("normal-reopen-after-redo", {
      ok: true,
      expected: "after second process restart, B at revision 4 is shown with undo history still available",
      result: summarizeStoredState(await readStoredState(launched.page, created.projectId)),
    });
    await context.close();
    context = null;
    await sleep(300);

    // --- Legacy project: same persisted data in a version 2 DB without a history store ---
    launched = await launchProfile(chromium, legacyProfile, errors);
    context = launched.context;
    const legacy = await createProjectWithFrame(launched.page, server.url, "RS03 Legacy");
    const beforeSeed = await waitStored(
      launched.page,
      legacy.projectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.nodeNames.includes("Frame 1") &&
        state.history?.storageRevision === 2,
      "legacy source project saved before downgrade simulation",
    );
    const legacyRecord = (await readStoredState(launched.page, legacy.projectId)).project;
    assert.ok(legacyRecord, "source project record exists before seeding legacy database");

    await launched.page.goto(`${server.url}/__rs03_seed.html`, { waitUntil: "load" });
    const seeded = await launched.page.evaluate(
      async ({ dbName, projectId, record }) => {
        await new Promise((resolve, reject) => {
          const del = indexedDB.deleteDatabase(dbName);
          del.onsuccess = () => resolve();
          del.onerror = () => reject(del.error ?? new Error("delete failed"));
          del.onblocked = () => reject(new Error("delete blocked"));
        });
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open(dbName, 2);
          req.onupgradeneeded = () => {
            const database = req.result;
            const projects = database.createObjectStore("projects", { keyPath: "projectId" });
            projects.createIndex("updatedAt", "updatedAt", { unique: false });
            const checkpoints = database.createObjectStore("checkpoints", { keyPath: "checkpointKey" });
            checkpoints.createIndex("projectId", "projectId", { unique: false });
            const assets = database.createObjectStore("assets", { keyPath: "assetKey" });
            assets.createIndex("projectId", "projectId", { unique: false });
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error("open failed"));
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("projects", "readwrite");
          tx.objectStore("projects").put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("seed failed"));
        });
        const result = {
          version: db.version,
          stores: Array.from(db.objectStoreNames),
          historyStorePresent: db.objectStoreNames.contains("history"),
          projectId,
        };
        db.close();
        return result;
      },
      { dbName: DB_NAME, projectId: legacy.projectId, record: legacyRecord },
    );
    assert.equal(seeded.version, 2);
    assert.equal(seeded.historyStorePresent, false);
    assert.deepEqual([...seeded.stores].sort(), ["assets", "checkpoints", "projects"]);
    await context.close();
    context = null;
    await sleep(300);
    recordStep("legacy-seed-version-2-without-history", {
      ok: true,
      expected: "same project record revision 2 stored in an actual IndexedDB version 2 database with no history store",
      result: { ...seeded, beforeSeed: beforeSeed, historyRecordRemoved: true },
    });

    launched = await launchProfile(chromium, legacyProfile, errors);
    context = launched.context;
    await launched.page.goto(legacy.designUrl, { waitUntil: "networkidle" });
    await launched.page.getByRole("application", { name: "Design canvas" }).waitFor();
    await launched.page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(launched.page), 2);
    assert.equal(await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(), true);
    assert.equal(await launched.page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    await launched.page.getByRole("button", { name: "Historia", exact: true }).click();
    await launched.page
      .getByText("Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.")
      .waitFor();
    const legacyStoredRaw = await readStoredState(launched.page, legacy.projectId);
    const legacyStored = summarizeStoredState(legacyStoredRaw);
    assert.equal(legacyStoredRaw.version, 5);
    assert.ok(legacyStoredRaw.stores.includes("history"));
    assert.ok(legacyStoredRaw.stores.includes("journal"));
    assert.ok(legacyStoredRaw.stores.includes("trash"));
    assert.equal(legacyStored.storageRevision, 2);
    assert.equal(legacyStored.documentRevision, 2);
    assert.ok(legacyStored.nodeNames.includes("Frame 1"));
    assert.equal(legacyStored.history, null);
    recordStep("legacy-open-after-restart", {
      ok: true,
      expected: "old v2 project opens after DB upgrade to v5 without history: revision 2 and Frame 1 stay intact, Cofnij/Ponów disabled, explicit boundary shown, history record stays null, journal and trash stores present",
      result: {
        revision: await revision(launched.page),
        undoDisabled: await launched.page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(),
        redoDisabled: await launched.page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(),
        boundaryText: "Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.",
        stored: legacyStored,
      },
    });
    await context.close();
    context = null;

    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = errors.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);
    report.ok = true;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(normalProfile, { recursive: true, force: true });
    fs.rmSync(legacyProfile, { recursive: true, force: true });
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
