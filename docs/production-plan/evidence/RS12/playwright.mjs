import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs12-report.json");
const recoveryExportPath = path.join(here, "rs12-recovery-export.json");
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
  task:
    "RS12 / M1-06 quota recovery: available storage estimate, last durable revision, quota alert, recovery download surviving cancel/failure, retry without reissuing edit, durable journal/history/named point after browser reopen",
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId; normal editor route",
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
    acceptDownloads: true,
    viewport: { width: 1440, height: 900 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachPageErrors(page, errors);
  return { context, page };
}

async function installQuotaInjection(page) {
  await page.addInitScript(() => {
    window.__rs12QuotaEnabled = false;
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__rs12QuotaEnabled) {
        throw new DOMException("Simulated Chromium QuotaExceededError", "QuotaExceededError");
      }
      return originalPut.apply(this, args);
    };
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
          const tx = db.transaction(
            ["projects", "checkpoints", "history", "journal"],
            "readonly",
          );
          let project = null;
          let history = null;
          let journal = null;
          let checkpoints = [];
          const projectRequest = tx.objectStore("projects").get(projectId);
          const historyRequest = tx.objectStore("history").get(projectId);
          const journalRequest = tx.objectStore("journal").get(projectId);
          const checkpointsRequest = tx.objectStore("checkpoints").getAll();
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          historyRequest.onsuccess = () => {
            history = historyRequest.result ?? null;
          };
          journalRequest.onsuccess = () => {
            journal = journalRequest.result ?? null;
          };
          checkpointsRequest.onsuccess = () => {
            checkpoints = (checkpointsRequest.result ?? []).filter(
              (item) => item && item.projectId === projectId,
            );
          };
          tx.oncomplete = () => {
            db.close();
            resolve({ version, stores, project, history, journal, checkpoints });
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

function summarizeDocument(documentJson) {
  const document = JSON.parse(documentJson);
  const nodes = document.manifest.pages?.[0]?.nodes ?? [];
  return {
    documentRevision: document.manifest.revision,
    projectId: document.manifest.project_id?.value ?? document.manifest.project_id,
    documentId: document.manifest.document_id?.value ?? document.manifest.document_id,
    pageId: document.manifest.pages?.[0]?.id?.value ?? document.manifest.pages?.[0]?.id,
    title: document.manifest.title,
    nodeNames: nodes.map((node) => node.name),
    nodeIds: nodes.map((node) => node.id?.value ?? node.id),
  };
}

function summarizeStoredState(state) {
  const projectDocument = state.project ? summarizeDocument(state.project.documentJson) : null;
  const summarizeEntry = (entry) => ({
    targetRevision: entry.targetRevision,
    documentRevision: JSON.parse(entry.documentJson).manifest.revision,
    changedIds: Array.isArray(entry.changedIds) ? entry.changedIds.length : 0,
  });
  return {
    dbVersion: state.version,
    stores: state.stores,
    projectId: state.project?.projectId ?? null,
    documentId: state.project?.documentId ?? null,
    title: state.project?.title ?? null,
    storageRevision: state.project?.storageRevision ?? null,
    documentRevision: projectDocument?.documentRevision ?? null,
    nodeNames: projectDocument?.nodeNames ?? [],
    nodeIds: projectDocument?.nodeIds ?? [],
    pageId: projectDocument?.pageId ?? null,
    writerTabId: state.project?.writerTabId ?? null,
    checkpoints: state.checkpoints
      .map((checkpoint) => ({
        storageRevision: checkpoint.storageRevision,
        documentRevision: checkpoint.documentRevision,
        writerTabId: checkpoint.writerTabId,
      }))
      .sort((a, b) => a.storageRevision - b.storageRevision),
    history: state.history
      ? {
          schemaVersion: state.history.schemaVersion,
          storageRevision: state.history.storageRevision,
          past: state.history.past.map(summarizeEntry),
          future: state.history.future.map(summarizeEntry),
          namedPoints: (state.history.namedPoints ?? []).map((point) => {
            const doc = summarizeDocument(point.documentJson);
            return {
              pointId: point.pointId,
              name: point.name,
              revision: point.revision,
              documentRevision: doc.documentRevision,
              nodeNames: doc.nodeNames,
              nodeIds: doc.nodeIds,
            };
          }),
        }
      : null,
    journal: state.journal
      ? {
          schemaVersion: state.journal.schemaVersion,
          storageRevision: state.journal.storageRevision,
          baseStorageRevision: state.journal.baseStorageRevision,
          baseDocumentRevision: state.journal.baseDocumentRevision,
          entryCount: state.journal.entries.length,
          orders: state.journal.entries.map((entry) => entry.order),
          checksums: state.journal.entries.map((entry) => entry.checksum),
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

function rawFingerprint(state) {
  return JSON.stringify({
    project: state.project,
    history: state.history,
    journal: state.journal,
    checkpoints: [...state.checkpoints].sort((a, b) => a.storageRevision - b.storageRevision),
  });
}

async function readEstimate(page) {
  const native = await page.evaluate(async () => {
    const supported = Boolean(
      typeof navigator !== "undefined" &&
        navigator.storage &&
        typeof navigator.storage.estimate === "function",
    );
    if (!supported) return { supported: false, usage: null, quota: null };
    const data = await navigator.storage.estimate();
    return {
      supported: true,
      usage: typeof data.usage === "number" ? data.usage : null,
      quota: typeof data.quota === "number" ? data.quota : null,
    };
  });
  const uiLine = await page
    .getByText(/^(Szacowane użycie magazynu:|Szacowany limit magazynu:)/)
    .innerText();
  return { native, uiLine };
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs12-"));
  let context = null;
  try {
    let launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    let page = launched.page;
    await installQuotaInjection(page);
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { ok: true, version: report.chromium });

    // Create a real project on the normal route and establish durable revision 2.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill("RS12 Quota Recovery");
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
    assert.equal(await revision(page), 1);

    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    const baseline = await waitStored(
      page,
      projectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.nodeNames.join("|") === "Frame 1" &&
        state.history?.past.length === 1 &&
        state.journal?.entryCount === 1,
      "baseline revision 2 with Frame 1, history and one journal entry",
    );
    const baselineRaw = await readStoredState(page, projectId);
    const baselineFingerprint = rawFingerprint(baselineRaw);
    recordStep("baseline-durable-frame", {
      ok: true,
      expected: "Frame 1 autosaved as storageRevision 2/documentRevision 2 with history past=1 and journal entries=1",
      result: baseline,
    });

    // Enable the deterministic quota condition, make an edit, and attempt save.
    await page.evaluate(() => {
      window.__rs12QuotaEnabled = true;
    });
    assert.equal(await page.evaluate(() => window.__rs12QuotaEnabled), true);
    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 3);
    await page.getByRole("button", { name: "Zapisz", exact: true }).click();
    const quotaAlert = page.getByText(
      "Brak miejsca w magazynie lokalnym. Zmiany nadal są w edytorze i nie zostały zapisane. Pobierz kopię odzyskiwania lub zwolnij miejsce i ponów zapis.",
      { exact: true },
    );
    await quotaAlert.waitFor();
    await page.getByRole("button", { name: "Ponów zapis", exact: true }).waitFor();

    // Name a point while quota is still active: the named point and history must stay in memory.
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    await page.getByLabel("Nazwa punktu").fill("Punkt RS12");
    await page.getByRole("button", { name: "Nazwij bieżący punkt", exact: true }).click();
    await page.getByText(/Nazwano punkt „Punkt RS12” przy rewizji 3/).waitFor();
    await page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    await sleep(200);

    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByText("Ostatnia trwała rewizja: 2", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("button", { name: "Ponów zapis", exact: true }).isEnabled(), true);
    const quotaEstimate = await readEstimate(page);
    assert.equal(quotaEstimate.native.supported, true);
    assert.equal(typeof quotaEstimate.native.usage, "number");
    assert.ok(quotaEstimate.native.quota > 0);
    assert.match(quotaEstimate.uiLine, /^Szacowane użycie magazynu: .+ z .+ \((\d+|<1)%\)\.$/);

    const afterQuotaRaw = await readStoredState(page, projectId);
    assert.equal(rawFingerprint(afterQuotaRaw), baselineFingerprint);
    recordStep("quota-exceeded-keeps-memory", {
      ok: true,
      expected:
        "QuotaExceededError aborts save; Tekst 1, history and named point stay in memory; durable state remains baseline revision 2; estimate and last durable revision visible",
      result: {
        alert: await quotaAlert.innerText(),
        lastDurableLabel: "Ostatnia trwała rewizja: 2",
        uiRevision: await revision(page),
        estimate: quotaEstimate,
        durableUnchanged: true,
        durable: summarizeStoredState(afterQuotaRaw),
      },
    });

    // User cancels the recovery download. The app creates a local Blob download that
    // completes too fast for Download.cancel() to catch it, so intercept the anchor's
    // native click before Chromium starts the download. The click returns normally to
    // downloadRecovery() and produces no file or exception, modeling a canceled download.
    await page.evaluate(() => {
      window.__rs12CanceledDownloadFile = null;
      window.__rs12OriginalAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this instanceof HTMLAnchorElement && this.download) {
          window.__rs12CanceledDownloadFile = this.download;
          return;
        }
        return window.__rs12OriginalAnchorClick.call(this);
      };
    });
    let unexpectedDownload = false;
    const markUnexpectedDownload = () => {
      unexpectedDownload = true;
    };
    page.on("download", markUnexpectedDownload);
    await page.getByRole("button", { name: "Pobierz kopię odzyskiwania", exact: true }).click();
    await page.waitForFunction(() => Boolean(window.__rs12CanceledDownloadFile));
    await sleep(150);
    page.off("download", markUnexpectedDownload);
    assert.equal(unexpectedDownload, false);
    const canceledFilename = await page.evaluate(() => {
      const filename = window.__rs12CanceledDownloadFile;
      HTMLAnchorElement.prototype.click = window.__rs12OriginalAnchorClick;
      delete window.__rs12CanceledDownloadFile;
      delete window.__rs12OriginalAnchorClick;
      return filename;
    });
    assert.equal(
      canceledFilename,
      `layouthero-recovery-${encodeURIComponent(projectId)}.json`,
    );
    const recoveryErrorText =
      "Nie udało się pobrać kopii odzyskiwania. Niezapisane zmiany pozostają w edytorze.";
    assert.equal(await page.getByText(recoveryErrorText, { exact: true }).count(), 0);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await page.getByText("Ostatnia trwała rewizja: 2", { exact: true }).count(), 1);
    assert.equal(await quotaAlert.isVisible(), true);
    assert.equal(rawFingerprint(await readStoredState(page, projectId)), baselineFingerprint);
    recordStep("recovery-download-canceled", {
      ok: true,
      expected:
        "a canceled recovery download (anchor click intercepted before browser starts download, click returns normally) keeps Tekst 1 and named point in memory, keeps quota alert and leaves durable state unchanged",
      result: {
        suggestedFilename: canceledFilename,
        nativeDownloadStarted: false,
        recoveryErrorVisible: false,
        nodes: ["Frame 1", "Tekst 1"],
        lastDurableRevision: 2,
        durableUnchanged: true,
      },
    });

    // Deterministically fail the recovery download path, then verify edits still remain.
    await page.evaluate(() => {
      window.__rs12OriginalCreateObjectURL = URL.createObjectURL;
      URL.createObjectURL = function () {
        throw new DOMException("Simulated download failure", "NotAllowedError");
      };
    });
    await page.getByRole("button", { name: "Pobierz kopię odzyskiwania", exact: true }).click();
    await page.getByText(recoveryErrorText, { exact: true }).waitFor();
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByText("Ostatnia trwała rewizja: 2", { exact: true }).count(), 1);
    assert.equal(await quotaAlert.isVisible(), true);
    assert.equal(rawFingerprint(await readStoredState(page, projectId)), baselineFingerprint);
    await page.evaluate(() => {
      if (window.__rs12OriginalCreateObjectURL) {
        URL.createObjectURL = window.__rs12OriginalCreateObjectURL;
        delete window.__rs12OriginalCreateObjectURL;
      }
    });
    recordStep("recovery-download-failed", {
      ok: true,
      expected:
        "failing URL.createObjectURL shows a recovery error without clearing unsaved edits, history, named points or durable bytes",
      result: {
        alert: recoveryErrorText,
        nodes: ["Frame 1", "Tekst 1"],
        uiRevision: 3,
        lastDurableRevision: 2,
        durableUnchanged: true,
      },
    });

    // Successful recovery download exports unsaved revision 3 and durable revision 2 fallback.
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Pobierz kopię odzyskiwania", exact: true }).click(),
    ]);
    await download.saveAs(recoveryExportPath);
    await page.waitForFunction(
      (text) => !document.body.innerText.includes(text),
      recoveryErrorText,
    );
    const recoveryBundle = JSON.parse(fs.readFileSync(recoveryExportPath, "utf8"));
    assert.equal(recoveryBundle.bundleType, "layouthero-recovery");
    assert.equal(recoveryBundle.bundleVersion, 1);
    assert.equal(recoveryBundle.projectId, projectId);
    assert.equal(recoveryBundle.baseRevision, 2);
    assert.equal(recoveryBundle.activeSnapshot.source, "unsaved");
    assert.equal(recoveryBundle.activeSnapshot.documentRevision, 3);
    const activeSummary = summarizeDocument(recoveryBundle.activeSnapshot.documentJson);
    assert.deepEqual(activeSummary.nodeNames, ["Frame 1", "Tekst 1"]);
    assert.ok(recoveryBundle.committedFallback);
    const fallbackSummary = summarizeDocument(recoveryBundle.committedFallback.documentJson);
    assert.equal(recoveryBundle.committedFallback.storageRevision, 2);
    assert.equal(recoveryBundle.committedFallback.documentRevision, 2);
    assert.deepEqual(fallbackSummary.nodeNames, ["Frame 1"]);
    assert.equal(rawFingerprint(await readStoredState(page, projectId)), baselineFingerprint);
    recordStep("recovery-download-saved", {
      ok: true,
      expected:
        "recovery download contains unsaved revision 3 (Frame 1, Tekst 1) and committed revision 2 fallback (Frame 1) without changing durable state",
      result: {
        file: "rs12-recovery-export.json",
        suggestedFilename: download.suggestedFilename(),
        bundleType: recoveryBundle.bundleType,
        bundleVersion: recoveryBundle.bundleVersion,
        baseRevision: recoveryBundle.baseRevision,
        activeSnapshot: {
          source: recoveryBundle.activeSnapshot.source,
          documentRevision: recoveryBundle.activeSnapshot.documentRevision,
          ...activeSummary,
        },
        committedFallback: {
          storageRevision: recoveryBundle.committedFallback.storageRevision,
          documentRevision: recoveryBundle.committedFallback.documentRevision,
          ...fallbackSummary,
        },
        durableUnchanged: true,
      },
    });

    // Lift quota condition and use only the explicit retry button; do not reissue the edit.
    await page.evaluate(() => {
      window.__rs12QuotaEnabled = false;
    });
    assert.equal(await page.evaluate(() => window.__rs12QuotaEnabled), false);
    await page.getByRole("button", { name: "Ponów zapis", exact: true }).click();
    const retried = await waitStored(
      page,
      projectId,
      (state) =>
        state.storageRevision === 3 &&
        state.documentRevision === 3 &&
        state.nodeNames.join("|") === "Frame 1|Tekst 1" &&
        state.history?.past.length === 2 &&
        state.history.namedPoints.length === 1 &&
        state.history.namedPoints[0]?.name === "Punkt RS12" &&
        state.history.namedPoints[0]?.revision === 3 &&
        state.journal?.entryCount === 2 &&
        state.journal.orders.join(",") === "1,2" &&
        state.journal.checksums.every((checksum) => /^[0-9a-f]{64}$/.test(checksum)),
      "retry saves same edit with history, named point and two journal entries",
    );
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.getByText("Ostatnia trwała rewizja: 3", { exact: true }).waitFor();
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await page.getByRole("button", { name: "Ponów zapis", exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Pobierz kopię odzyskiwania", exact: true }).count(), 0);
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    const pointOption = page.getByRole("option", { name: /Punkt RS12 — rewizja 3/ });
    await pointOption.waitFor({ state: "attached" });
    const pointOptionText = await pointOption.textContent();
    await page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    const retryEstimate = await readEstimate(page);
    const retriedRaw = await readStoredState(page, projectId);
    const retriedFingerprint = rawFingerprint(retriedRaw);
    assert.notEqual(retriedFingerprint, baselineFingerprint);
    assert.equal(retried.nodeIds.length, 2);
    assert.equal(new Set(retried.nodeIds).size, 2);
    assert.ok(retried.nodeIds.includes(baseline.nodeIds[0]));
    recordStep("retry-without-reissue", {
      ok: true,
      expected:
        "after lifting quota, Ponów zapis alone commits the same revision 3 with 2 nodes, history past=2, named point Punkt RS12 (rev 3), journal entries 1..2, no duplicate edit",
      result: {
        uiRevision: await revision(page),
        lastDurableLabel: "Ostatnia trwała rewizja: 3",
        status: "Zapisano lokalnie",
        namedPointOption: pointOptionText,
        estimate: retryEstimate,
        stored: retried,
      },
    });

    // Close the whole persistent browser process and reopen the same profile.
    const firstBrowser = context.browser();
    await context.close();
    assert.equal(firstBrowser?.isConnected() ?? false, false);
    context = null;
    await sleep(300);
    recordStep("browser-close", {
      ok: true,
      expected: "persistent Chromium context closes and ends the first browser process",
      result: { firstProcessConnected: false, profileReused: true },
    });

    launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    page = launched.page;
    await page.goto(designUrl, { waitUntil: "networkidle" });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByText("Zapisano lokalnie", { exact: true }).count(), 1);
    assert.equal(await page.getByText("Ostatnia trwała rewizja: 3", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    const reopenedPoint = page.getByRole("option", { name: /Punkt RS12 — rewizja 3/ });
    await reopenedPoint.waitFor({ state: "attached" });
    const reopenedPointText = await reopenedPoint.textContent();
    await page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    const reopenedEstimate = await readEstimate(page);
    const reopenedRaw = await readStoredState(page, projectId);
    assert.equal(rawFingerprint(reopenedRaw), retriedFingerprint);
    const reopened = summarizeStoredState(reopenedRaw);
    assert.equal(reopened.storageRevision, 3);
    assert.equal(reopened.documentRevision, 3);
    assert.deepEqual(reopened.nodeNames, ["Frame 1", "Tekst 1"]);
    assert.deepEqual(reopened.nodeIds, retried.nodeIds);
    assert.equal(reopened.history?.past.length, 2);
    assert.equal(reopened.history?.namedPoints[0]?.name, "Punkt RS12");
    assert.equal(reopened.history?.namedPoints[0]?.revision, 3);
    assert.deepEqual(reopened.history?.namedPoints[0]?.nodeNames, ["Frame 1", "Tekst 1"]);
    assert.equal(reopened.journal?.entryCount, 2);
    assert.deepEqual(reopened.journal?.orders, [1, 2]);
    assert.deepEqual(reopened.journal?.checksums, retried.journal?.checksums);
    recordStep("reopen-durable-state", {
      ok: true,
      expected:
        "after closing and relaunching Chromium on the same profile, the route opens revision 3 with Frame 1, Tekst 1, named point, history and journal intact",
      result: {
        uiRevision: await revision(page),
        lastDurableLabel: "Ostatnia trwała rewizja: 3",
        status: "Zapisano lokalnie",
        namedPointOption: reopenedPointText,
        estimate: reopenedEstimate,
        durable: reopened,
      },
    });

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
    fs.rmSync(profile, { recursive: true, force: true });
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
