import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const webDir = path.join(repoDir, "apps/web");
const coreEntry = path.resolve(repoDir, "packages/core/src/index.ts");
const reportPath = path.join(here, "rs05-report.json");
const DB_NAME = "layouthero-checkpoints";
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const MAX_HISTORY_BYTES = 3300;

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

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until Vite is listening
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function readStoredState(page, projectId, assetKey) {
  return page.evaluate(
    async ({ dbName, projectId, assetKey }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => {
          const db = request.result;
          const version = db.version;
          const stores = Array.from(db.objectStoreNames).sort();
          const tx = db.transaction(["projects", "history", "checkpoints", "assets"], "readonly");
          let project = null;
          let history = null;
          let checkpoints = [];
          let asset = null;
          const projectRequest = tx.objectStore("projects").get(projectId);
          const historyRequest = tx.objectStore("history").get(projectId);
          const checkpointsRequest = tx.objectStore("checkpoints").getAll();
          const assetRequest = tx.objectStore("assets").get(assetKey);
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          historyRequest.onsuccess = () => {
            history = historyRequest.result ?? null;
          };
          checkpointsRequest.onsuccess = () => {
            checkpoints = (checkpointsRequest.result ?? [])
              .filter((record) => record.projectId === projectId)
              .sort((a, b) => String(a.checkpointKey).localeCompare(String(b.checkpointKey)));
          };
          assetRequest.onsuccess = () => {
            const record = assetRequest.result;
            if (!record) return;
            const { bytes, ...meta } = record;
            let binary = "";
            for (let i = 0; i < bytes.length; i += 1) {
              binary += String.fromCharCode(bytes[i]);
            }
            asset = {
              ...meta,
              byteSize: bytes.byteLength,
              bytesBase64: btoa(binary),
            };
          };
          tx.oncomplete = () => {
            db.close();
            resolve({ version, stores, project, history, checkpoints, asset });
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error("read transaction failed"));
          };
        };
      }),
    { dbName: DB_NAME, projectId, assetKey },
  );
}

async function listStoredAssets(page, projectId) {
  return page.evaluate(
    async ({ dbName, projectId }) => {
      const storage = await import("/src/storage/index.ts");
      const repo = storage.createCheckpointRepository({ dbName, tabId: "rs05-verify" });
      const listed = await repo.listProjectAssets(projectId);
      await repo.close();
      if (!listed.ok) return { ok: false, code: listed.error.code };
      const assets = listed.value.assets.map((asset) => {
        let binary = "";
        for (let i = 0; i < asset.bytes.length; i += 1) {
          binary += String.fromCharCode(asset.bytes[i]);
        }
        return {
          sha256: asset.sha256,
          mimeType: asset.mimeType,
          byteSize: asset.byteSize,
          bytesBase64: btoa(binary),
        };
      });
      return { ok: true, assets };
    },
    { dbName: DB_NAME, projectId },
  );
}

let expectedAssetSha = null;

function summarizeState(state) {
  let document = null;
  try {
    document = state.project ? JSON.parse(state.project.documentJson) : null;
  } catch {
    document = null;
  }
  const nodes = document?.manifest?.pages?.[0]?.nodes ?? [];
  return {
    dbVersion: state.version,
    stores: state.stores,
    project: state.project
      ? {
          projectId: state.project.projectId,
          documentId: state.project.documentId,
          title: state.project.title,
          storageRevision: state.project.storageRevision,
          documentRevision: state.project.documentRevision,
          nodes: nodes.map((node) => ({
            id: node.id?.value ?? node.id,
            name: node.name,
            kind: node.kind,
            asset_ref: node.asset_ref,
          })),
        }
      : null,
    history: state.history
      ? {
          schemaVersion: state.history.schemaVersion,
          storageRevision: state.history.storageRevision,
          pastRevisions: state.history.past.map((entry) => entry.targetRevision),
          futureRevisions: state.history.future.map((entry) => entry.targetRevision),
          namedPoints: (state.history.namedPoints ?? []).map((point) => ({
            id: point.pointId,
            name: point.name,
            revision: point.revision,
            referencesImage:
              expectedAssetSha !== null && String(point.documentJson).includes(expectedAssetSha),
          })),
          bytes: Buffer.byteLength(JSON.stringify(state.history), "utf8"),
        }
      : null,
    checkpoints: state.checkpoints.map((record) => ({
      checkpointKey: record.checkpointKey,
      storageRevision: record.storageRevision,
      documentRevision: record.documentRevision,
    })),
    asset: state.asset
      ? {
          sha256: state.asset.sha256,
          mimeType: state.asset.mimeType,
          byteSize: state.asset.byteSize,
          bytesBase64: state.asset.bytesBase64,
        }
      : null,
  };
}

const report = {
  ok: false,
  task: "RS05 history compaction: explicit byte budget, protected named points and asset bytes, injected interruption rollback",
  route:
    "/p/:projectId/design/:pageId -> Historia named points -> Otwórz jako kopię projektu -> /p/:copyProjectId/design/:pageId",
  account: "none (local project, no account or AI)",
  database: DB_NAME,
  maxHistoryBytes: MAX_HISTORY_BYTES,
  chromium: null,
  steps: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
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

async function run() {
  const playwright = createRequire(import.meta.url)(findPlaywright());
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const viteBin = path.join(webDir, "node_modules/.bin/vite");
  const server = spawn(viteBin, ["--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: webDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverStderr = "";
  server.stderr.on("data", (chunk) => {
    serverStderr += chunk.toString();
  });

  let browser;
  const errors = { pageErrors: [], consoleErrors: [], failedUrls: [] };
  try {
    await waitForServer(`${baseUrl}/projects`);
    browser = await playwright.chromium.launch({
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
      headless: true,
      viewport: { width: 1440, height: 900 },
    });
    report.chromium = browser.version();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    attachPageErrors(page, errors);
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });

    // 1. Seed a project with a PNG asset and pinned points through the real repository,
    // then commit a larger history with a small explicit byte budget to force compaction.
    const seeded = await page.evaluate(
      async ({ dbName, coreFsUrl, pngBase64, maxHistoryBytes }) => {
        const storage = await import("/src/storage/index.ts");
        const core = await import(coreFsUrl);
        const png = Uint8Array.from(atob(pngBase64), (char) => char.charCodeAt(0));
        const sha = await core.sha256Hex(png);
        const projectId = "proj-rs05";
        const documentId = "doc-rs05";
        const seedRepo = storage.createCheckpointRepository({ dbName, tabId: "rs05-seed" });
        const created = await seedRepo.createProject({
          projectId,
          documentId,
          title: "RS05 Source",
          initialAssets: [{ bytes: png, mimeType: "image/png", width: 1, height: 1 }],
        });
        if (!created.ok) return { ok: false, error: created.error.code };
        const store = new core.DocumentStore({
          document: created.value.document,
          defaultActor: core.createOwnerActor("local-owner"),
        });
        const imageNode = {
          id: core.parseId("img-oldest"),
          kind: "image",
          name: "Obraz źródłowy",
          parent_id: null,
          children: [],
          visible: true,
          locked: false,
          geometry: { x: 0, y: 0, width: 32, height: 32, rotation: 0 },
          layout: { kind: "none" },
          size_mode: ["fixed", "fixed"],
          min: [0, 0],
          max: [1000, 1000],
          paint: { kind: "none" },
          asset_ref: sha,
          component_ref: null,
          overrides: {},
          semantic_role: null,
        };
        const create = store.applyBatch({
          expected_revision: 1,
          operations: [{ kind: "CreateNode", node: imageNode }],
        });
        if (!create.ok) return { ok: false, error: create.error.code };
        const pageId = created.value.document.manifest.pages[0].id.value;
        const point2 = {
          id: "point-2",
          name: "Oldest image",
          revision: 2,
          document: structuredClone(store.getDocument()),
          createdAt: "2026-12-18T10:00:01.000Z",
        };
        const saved2 = await seedRepo.commit({
          projectId,
          expectedRevision: 1,
          document: store.getDocument(),
          history: store.exportHistory(),
          namedPoints: [point2],
        });
        if (!saved2.ok) return { ok: false, error: saved2.error.code };
        const edit = (expectedRevision, name) => {
          const result = store.applyBatch({
            expected_revision: expectedRevision,
            operations: [
              { kind: "UpdateNode", id: core.parseId("img-oldest"), patch: { name } },
            ],
          });
          if (!result.ok) throw new Error(result.error.code);
        };
        edit(2, "Edycja 3");
        edit(3, "Edycja 4");
        edit(4, "Edycja 5");
        const point5 = {
          id: "point-5",
          name: "Pinned 5",
          revision: 5,
          document: structuredClone(store.getDocument()),
          createdAt: "2026-12-18T10:00:02.000Z",
        };
        edit(5, "Edycja 6");
        await seedRepo.close();
        const budgetRepo = storage.createCheckpointRepository({
          dbName,
          tabId: "rs05-budget",
          maxHistoryBytes,
        });
        const compacted = await budgetRepo.commit({
          projectId,
          expectedRevision: 2,
          document: store.getDocument(),
          history: store.exportHistory(),
          namedPoints: [point2, point5],
        });
        await budgetRepo.close();
        if (!compacted.ok) return { ok: false, error: compacted.error.code };
        return {
          ok: true,
          projectId,
          documentId,
          pageId,
          sha,
          storageRevision: compacted.value.revision,
          documentRevision: compacted.value.documentRevision,
        };
      },
      { dbName: DB_NAME, coreFsUrl: `/@fs${coreEntry}`, pngBase64: PNG_BASE64, maxHistoryBytes: MAX_HISTORY_BYTES },
    );
    assert.equal(seeded.ok, true, JSON.stringify(seeded));
    expectedAssetSha = seeded.sha;
    const sourceBeforeUi = await readStoredState(page, seeded.projectId, `${seeded.projectId}:${seeded.sha}`);
    assert.equal(sourceBeforeUi.version, 5);
    assert.deepEqual(sourceBeforeUi.stores, ["assets", "checkpoints", "history", "journal", "projects", "trash"]);
    assert.equal(seeded.storageRevision, 3);
    assert.equal(seeded.documentRevision, 6);
    assert.ok(Buffer.byteLength(JSON.stringify(sourceBeforeUi.history), "utf8") <= MAX_HISTORY_BYTES);
    assert.deepEqual(sourceBeforeUi.history.past.map((entry) => entry.targetRevision), [5]);
    assert.deepEqual(sourceBeforeUi.history.future, []);
    assert.deepEqual(
      sourceBeforeUi.history.namedPoints.map((point) => point.pointId),
      ["point-2", "point-5"],
    );
    assert.equal(sourceBeforeUi.asset?.bytesBase64, PNG_BASE64);
    recordStep("seed-and-compact-over-budget", {
      ok: true,
      expected:
        "6 revisions with 2 pinned points and a 3300-byte budget compact to <=3300 bytes, retaining both pinned points and only the newest past entry; PNG asset bytes stay stored",
      result: summarizeState(sourceBeforeUi),
    });

    // 2. Prepare an interruption project in memory, then abort its compaction transaction and verify rollback.
    const prepared = await page.evaluate(
      async ({ dbName, coreFsUrl, pngBase64 }) => {
        const storage = await import("/src/storage/index.ts");
        const core = await import(coreFsUrl);
        const png = Uint8Array.from(atob(pngBase64), (char) => char.charCodeAt(0));
        const sha = await core.sha256Hex(png);
        const projectId = "proj-rs05-interrupt";
        const documentId = "doc-rs05-interrupt";
        const seedRepo = storage.createCheckpointRepository({ dbName, tabId: "rs05-interrupt-seed" });
        const created = await seedRepo.createProject({
          projectId,
          documentId,
          title: "RS05 Interrupt",
          initialAssets: [{ bytes: png, mimeType: "image/png", width: 1, height: 1 }],
        });
        if (!created.ok) return { ok: false, error: created.error.code };
        const store = new core.DocumentStore({
          document: created.value.document,
          defaultActor: core.createOwnerActor("local-owner"),
        });
        const imageNode = {
          id: core.parseId("img-oldest"),
          kind: "image",
          name: "Obraz źródłowy",
          parent_id: null,
          children: [],
          visible: true,
          locked: false,
          geometry: { x: 0, y: 0, width: 32, height: 32, rotation: 0 },
          layout: { kind: "none" },
          size_mode: ["fixed", "fixed"],
          min: [0, 0],
          max: [1000, 1000],
          paint: { kind: "none" },
          asset_ref: sha,
          component_ref: null,
          overrides: {},
          semantic_role: null,
        };
        const create = store.applyBatch({
          expected_revision: 1,
          operations: [{ kind: "CreateNode", node: imageNode }],
        });
        if (!create.ok) return { ok: false, error: create.error.code };
        const point2 = {
          id: "point-2",
          name: "Oldest image",
          revision: 2,
          document: structuredClone(store.getDocument()),
          createdAt: "2026-12-18T10:00:01.000Z",
        };
        const saved2 = await seedRepo.commit({
          projectId,
          expectedRevision: 1,
          document: store.getDocument(),
          history: store.exportHistory(),
          namedPoints: [point2],
        });
        if (!saved2.ok) return { ok: false, error: saved2.error.code };
        const edit = (expectedRevision, name) => {
          const result = store.applyBatch({
            expected_revision: expectedRevision,
            operations: [
              { kind: "UpdateNode", id: core.parseId("img-oldest"), patch: { name } },
            ],
          });
          if (!result.ok) throw new Error(result.error.code);
        };
        edit(2, "Edycja 3");
        edit(3, "Edycja 4");
        edit(4, "Edycja 5");
        const point5 = {
          id: "point-5",
          name: "Pinned 5",
          revision: 5,
          document: structuredClone(store.getDocument()),
          createdAt: "2026-12-18T10:00:02.000Z",
        };
        edit(5, "Edycja 6");
        await seedRepo.close();
        window.__rs05Interrupt = {
          projectId,
          document: structuredClone(store.getDocument()),
          history: structuredClone(store.exportHistory()),
          namedPoints: [point2, point5],
        };
        return { ok: true, projectId, sha };
      },
      { dbName: DB_NAME, coreFsUrl: `/@fs${coreEntry}`, pngBase64: PNG_BASE64 },
    );
    assert.equal(prepared.ok, true, JSON.stringify(prepared));
    const interruptBefore = await readStoredState(page, prepared.projectId, `${prepared.projectId}:${prepared.sha}`);

    const abortOutcome = await page.evaluate(
      async ({ dbName, maxHistoryBytes }) => {
        const storage = await import("/src/storage/index.ts");
        const payload = window.__rs05Interrupt;
        let armed = true;
        const repo = storage.createCheckpointRepository({
          dbName,
          tabId: "rs05-interrupt-abort",
          maxHistoryBytes,
          onBeforeCommit: ({ transaction }) => {
            if (armed) {
              armed = false;
              transaction.abort();
            }
          },
        });
        const result = await repo.commit({
          projectId: payload.projectId,
          expectedRevision: 2,
          document: payload.document,
          history: payload.history,
          namedPoints: payload.namedPoints,
        });
        await repo.close();
        return result.ok ? { ok: true, code: "OK" } : { ok: false, code: result.error.code };
      },
      { dbName: DB_NAME, maxHistoryBytes: MAX_HISTORY_BYTES },
    );
    assert.deepEqual(abortOutcome, { ok: false, code: "TRANSACTION_ABORTED" });
    const interruptAfterAbort = await readStoredState(page, prepared.projectId, `${prepared.projectId}:${prepared.sha}`);
    assert.deepEqual(interruptAfterAbort, interruptBefore);

    const interruptReloaded = await page.evaluate(
      async ({ dbName, projectId }) => {
        const storage = await import("/src/storage/index.ts");
        const repo = storage.createCheckpointRepository({ dbName, tabId: "rs05-interrupt-read" });
        const loaded = await repo.reopen(projectId);
        const assets = await repo.listProjectAssets(projectId);
        await repo.close();
        if (!loaded.ok) return { ok: false, error: loaded.error.code };
        if (!assets.ok) return { ok: false, error: assets.error.code };
        const asset = assets.value.assets[0];
        let binary = "";
        if (asset) {
          for (let i = 0; i < asset.bytes.length; i += 1) {
            binary += String.fromCharCode(asset.bytes[i]);
          }
        }
        return {
          ok: true,
          storageRevision: loaded.value.revision,
          documentRevision: loaded.value.document.manifest.revision,
          nodeNames: loaded.value.document.manifest.pages[0].nodes.map((node) => node.name),
          namedPoints: loaded.value.namedPoints.map((point) => point.id),
          historyPast: (loaded.value.history?.past ?? []).map((entry) => entry.target_revision),
          assetBytesBase64: asset ? btoa(binary) : null,
        };
      },
      { dbName: DB_NAME, projectId: prepared.projectId },
    );
    assert.equal(interruptReloaded.ok, true, JSON.stringify(interruptReloaded));
    assert.equal(interruptReloaded.storageRevision, 2);
    assert.equal(interruptReloaded.documentRevision, 2);
    assert.deepEqual(interruptReloaded.nodeNames, ["Obraz źródłowy"]);
    assert.deepEqual(interruptReloaded.namedPoints, ["point-2"]);
    assert.deepEqual(interruptReloaded.historyPast, [1]);
    assert.equal(interruptReloaded.assetBytesBase64, PNG_BASE64);
    recordStep("interrupted-compaction-rollback", {
      ok: true,
      expected:
        "aborting the compaction transaction returns TRANSACTION_ABORTED and leaves projects, history, checkpoints and assets byte-identical; reopening still sees revision 2 and the original PNG",
      result: {
        abortOutcome,
        rawStateEqualBeforeAfter: true,
        before: summarizeState(interruptBefore),
        afterAbort: summarizeState(interruptAfterAbort),
        reloaded: interruptReloaded,
      },
    });

    const retryOutcome = await page.evaluate(
      async ({ dbName, maxHistoryBytes }) => {
        const storage = await import("/src/storage/index.ts");
        const payload = window.__rs05Interrupt;
        const repo = storage.createCheckpointRepository({
          dbName,
          tabId: "rs05-interrupt-retry",
          maxHistoryBytes,
        });
        const result = await repo.commit({
          projectId: payload.projectId,
          expectedRevision: 2,
          document: payload.document,
          history: payload.history,
          namedPoints: payload.namedPoints,
        });
        await repo.close();
        return result.ok
          ? { ok: true, storageRevision: result.value.revision, documentRevision: result.value.documentRevision }
          : { ok: false, code: result.error.code };
      },
      { dbName: DB_NAME, maxHistoryBytes: MAX_HISTORY_BYTES },
    );
    assert.deepEqual(retryOutcome, { ok: true, storageRevision: 3, documentRevision: 6 });
    const interruptAfterRetry = await readStoredState(page, prepared.projectId, `${prepared.projectId}:${prepared.sha}`);
    assert.ok(Buffer.byteLength(JSON.stringify(interruptAfterRetry.history), "utf8") <= MAX_HISTORY_BYTES);
    assert.deepEqual(interruptAfterRetry.history.past.map((entry) => entry.targetRevision), [5]);
    assert.deepEqual(
      interruptAfterRetry.history.namedPoints.map((point) => point.pointId),
      ["point-2", "point-5"],
    );
    assert.equal(interruptAfterRetry.asset?.bytesBase64, PNG_BASE64);
    recordStep("retry-compaction-after-abort", {
      ok: true,
      expected:
        "retrying the same commit after the injected abort succeeds, compacts the history to <=3300 bytes, keeps both pinned points and preserves PNG bytes",
      result: summarizeState(interruptAfterRetry),
    });

    // 3. Open the compacted source in the real UI and copy the oldest retained pinned point.
    await page.goto(`${baseUrl}/p/${seeded.projectId}/design/${seeded.pageId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Edycja 6, image/i }).waitFor();
    await page.getByText(/^Revision 6$/).waitFor();
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    const pointSelect = page.getByLabel("Nazwany punkt");
    await pointSelect.waitFor();
    const options = await pointSelect.locator("option").allTextContents();
    assert.ok(options.some((text) => /Oldest image — rewizja 2/.test(text)), JSON.stringify(options));
    assert.ok(options.some((text) => /Pinned 5 — rewizja 5/.test(text)), JSON.stringify(options));
    assert.equal(await page.getByText(/Historia sprzed ponownego otwarcia/).count(), 0);
    await pointSelect.selectOption("point-2");
    const sourceBeforeCopy = await readStoredState(page, seeded.projectId, `${seeded.projectId}:${seeded.sha}`);
    await page.getByRole("button", { name: "Otwórz jako kopię projektu", exact: true }).click();
    await page.waitForURL((url) => {
      const pathname = url.pathname;
      return /^\/p\/[^/]+\/design\/[^/]+$/.test(pathname) && pathname.split("/")[2] !== seeded.projectId;
    });
    const copyUrl = page.url();
    const copyProjectId = decodeURIComponent(new URL(copyUrl).pathname.split("/")[2]);
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Obraz źródłowy, image/i }).waitFor();
    await page.getByText(/^Revision 1$/).waitFor();

    const copyState = await readStoredState(page, copyProjectId, `${copyProjectId}:${seeded.sha}`);
    assert.equal(copyState.version, 5);
    assert.equal(copyState.history, null);
    assert.equal(copyState.project.documentRevision, 1);
    assert.equal(copyState.project.storageRevision, 1);
    assert.equal(copyState.project.title, "RS05 Source — Oldest image");
    const copyDocument = JSON.parse(copyState.project.documentJson);
    const copyNodes = copyDocument.manifest.pages[0].nodes;
    assert.equal(copyNodes.length, 1);
    assert.equal(copyNodes[0].name, "Obraz źródłowy");
    assert.equal(copyNodes[0].kind, "image");
    assert.equal(copyNodes[0].asset_ref, seeded.sha);
    assert.equal(copyState.asset?.sha256, seeded.sha);
    assert.equal(copyState.asset?.mimeType, "image/png");
    assert.equal(copyState.asset?.bytesBase64, PNG_BASE64);
    const copyListedAssets = await listStoredAssets(page, copyProjectId);
    assert.equal(copyListedAssets.ok, true, JSON.stringify(copyListedAssets));
    assert.deepEqual(copyListedAssets.assets, [
      {
        sha256: seeded.sha,
        mimeType: "image/png",
        byteSize: Uint8Array.from(atob(PNG_BASE64), (char) => char.charCodeAt(0)).byteLength,
        bytesBase64: PNG_BASE64,
      },
    ]);
    const sourceAfterCopy = await readStoredState(page, seeded.projectId, `${seeded.projectId}:${seeded.sha}`);
    assert.deepEqual(sourceAfterCopy, sourceBeforeCopy);
    recordStep("ui-open-oldest-pinned-point-copy", {
      ok: true,
      expected:
        "History dialog lists both retained pinned points in the compacted project; selecting the oldest point and copying it opens revision 1 with the original image node and an asset copy whose bytes equal the original PNG",
      result: {
        sourceOptions: options,
        copyUrl,
        copyProjectId,
        copyState: summarizeState(copyState),
        copyListedAssets,
        sourceUnchangedByCopy: true,
      },
    });

    const unexpectedConsoleErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedFailedUrls = errors.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedConsoleErrors, []);
    assert.deepEqual(unexpectedFailedUrls, []);
    report.ok = true;
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill("SIGTERM");
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    if (serverStderr && !report.ok) {
      console.error("[vite stderr]", serverStderr.slice(-2000));
    }
  }
}

run().catch((error) => {
  report.ok = false;
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exit(1);
});
