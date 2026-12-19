import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs06-report.json");
const recoveryExportPath = path.join(here, "rs06-recovery-export.json");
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
  task: "RS06 / M1-06 two-tab conflict: same base, winning durable edit, stale tab cannot overwrite without notification, visible diff vs durable version and own recovery copy download",
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId; second tab on the same editor route with BroadcastChannel unavailable",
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

async function openDesignFromProject(page, appUrl, title) {
  await page.goto(`${appUrl}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill(title);
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name: "Design", exact: true })
    .click();
  await page.getByRole("application", { name: "Design canvas" }).waitFor();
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs06-"));
  let context = null;
  try {
    const launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    const pageA = launched.page;
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { ok: true, version: report.chromium });

    // Tab A creates a real project and opens the normal editor route at revision 1.
    await openDesignFromProject(pageA, server.url, "RS06 Two Tabs");
    const canvasA = pageA.getByRole("application", { name: "Design canvas" });
    const designUrl = pageA.url();
    const projectId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    assert.equal(await revision(pageA), 1);

    // Tab B opens the same editor route at the same base revision, but without BroadcastChannel
    // to simulate a suspended/background stale tab that misses peer notifications.
    const pageB = await context.newPage();
    attachPageErrors(pageB, errors);
    await pageB.addInitScript(() => {
      Object.defineProperty(window, "BroadcastChannel", {
        value: undefined,
        configurable: true,
        writable: true,
      });
    });
    await pageB.goto(designUrl, { waitUntil: "networkidle" });
    const canvasB = pageB.getByRole("application", { name: "Design canvas" });
    await canvasB.waitFor();
    assert.equal(await pageB.evaluate(() => typeof BroadcastChannel), "undefined");
    assert.equal(await revision(pageB), 1);
    assert.equal(await pageB.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    recordStep("two-tabs-same-base", {
      ok: true,
      expected: "two tabs open the same project on the normal editor route at base revision 1; stale tab has no BroadcastChannel",
      result: { designUrl, projectId, tabARevision: await revision(pageA), tabBRevision: await revision(pageB), broadcastChannelInTabB: "undefined" },
    });

    // Winner tab A creates Frame 1; autosave persists revision 2.
    await pageA.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvasA.focus();
    await pageA.keyboard.press("Enter");
    await pageA.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    const storedWinner = await waitStored(
      pageA,
      projectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.nodeNames.includes("Frame 1") &&
        state.history?.past.length === 1 &&
        state.journal?.entryCount === 1,
      "winner autosave with Frame 1, history and journal",
    );
    const frameNodeId = storedWinner.nodeIds[storedWinner.nodeNames.indexOf("Frame 1")];
    recordStep("winner-durable-edit", {
      ok: true,
      expected: "winner tab autosaves Frame 1 at storage revision 2 with history and journal entry",
      result: storedWinner,
    });

    // Winner names a point; storage revision advances but document revision, history and journal stay intact.
    await pageA.getByRole("button", { name: "Historia", exact: true }).click();
    await pageA.getByLabel("Nazwa punktu").fill("Winner");
    await pageA.getByRole("button", { name: "Nazwij bieżący punkt", exact: true }).click();
    await pageA.getByText(/Nazwano punkt „Winner” przy rewizji 2/).waitFor();
    const storedWinnerNamed = await waitStored(
      pageA,
      projectId,
      (state) =>
        state.storageRevision === 3 &&
        state.documentRevision === 2 &&
        state.history?.namedPoints.length === 1 &&
        state.history.namedPoints[0]?.name === "Winner" &&
        state.history.namedPoints[0]?.revision === 2 &&
        state.journal?.entryCount === 1 &&
        state.journal.orders.join(",") === "1",
      "winner named point persisted without losing journal",
    );
    await pageA.getByRole("button", { name: "Zamknij historię", exact: true }).click();

    // Stale tab B missed the notification and still shows base revision 1.
    assert.equal(await revision(pageB), 1);
    assert.equal(await pageB.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const durableBeforeRaw = await readStoredState(pageB, projectId);
    const durableBefore = summarizeStoredState(durableBeforeRaw);
    const durableBeforeFingerprint = rawFingerprint(durableBeforeRaw);
    recordStep("durable-winner-snapshot", {
      ok: true,
      expected: "winner storage has Frame 1, named point Winner and one intact journal entry before stale tab attempts save",
      result: durableBefore,
    });

    // Stale tab B edits on the same base and attempts to save.
    await pageB.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvasB.focus();
    await pageB.keyboard.press("Enter");
    await pageB.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(pageB), 2);
    await pageB.getByRole("button", { name: "Zapisz", exact: true }).click();
    const conflictAlert = pageB.getByText(
      "Konflikt kart: inna karta zapisała ten projekt. Lokalne zmiany są nadal otwarte.",
    );
    await conflictAlert.waitFor();
    const comparisonRegion = pageB.getByRole("region", {
      name: "Porównanie z wersją aktywną",
    });
    await comparisonRegion.waitFor();
    await comparisonRegion
      .getByText("Tylko w aktywnej wersji: Frame 1", { exact: true })
      .waitFor();
    const comparisonText = await comparisonRegion.innerText();
    assert.match(comparisonText, /Aktywna wersja: rewizja zapisu 3, rewizja dokumentu 2/);
    assert.match(comparisonText, /Twoja kopia: baza 1, rewizja dokumentu 2/);
    assert.match(comparisonText, /Tylko w aktywnej wersji: Frame 1/);
    assert.match(comparisonText, /Tylko w Twojej kopii: Tekst 1/);
    assert.equal(await pageB.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await pageB.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    recordStep("stale-tab-conflict-diff", {
      ok: true,
      expected:
        "stale tab save is rejected with TAB_CONFLICT, local Tekst 1 remains, and visible comparison shows durable Frame 1 vs local Tekst 1",
      result: {
        alert: await conflictAlert.innerText(),
        comparisonText,
        staleTabRevision: await revision(pageB),
        staleTabNodes: ["Tekst 1"],
        durableNodes: ["Frame 1"],
        base: 1,
        durableStorageRevision: 3,
      },
    });

    // Durable winner state must be byte-for-byte intact after the stale attempt.
    const durableAfterStaleRaw = await readStoredState(pageB, projectId);
    const durableAfterStale = summarizeStoredState(durableAfterStaleRaw);
    assert.equal(rawFingerprint(durableAfterStaleRaw), durableBeforeFingerprint);
    assert.equal(durableAfterStale.storageRevision, 3);
    assert.equal(durableAfterStale.documentRevision, 2);
    assert.deepEqual(durableAfterStale.nodeNames, ["Frame 1"]);
    assert.equal(durableAfterStale.history?.namedPoints[0]?.name, "Winner");
    assert.equal(durableAfterStale.journal?.entryCount, 1);
    recordStep("durable-winner-preserved", {
      ok: true,
      expected: "failed stale save leaves project, checkpoints, named points and journal unchanged",
      result: durableAfterStale,
    });

    // Stale tab downloads its own unsaved recoverable copy.
    const [download] = await Promise.all([
      pageB.waitForEvent("download"),
      pageB.getByRole("button", { name: "Pobierz kopię odzyskiwania", exact: true }).click(),
    ]);
    await download.saveAs(recoveryExportPath);
    const recoveryBundle = JSON.parse(fs.readFileSync(recoveryExportPath, "utf8"));
    assert.equal(recoveryBundle.bundleType, "layouthero-recovery");
    assert.equal(recoveryBundle.bundleVersion, 1);
    assert.equal(recoveryBundle.projectId, projectId);
    assert.equal(recoveryBundle.baseRevision, 1);
    assert.equal(recoveryBundle.activeSnapshot.source, "unsaved");
    const activeSummary = summarizeDocument(recoveryBundle.activeSnapshot.documentJson);
    assert.equal(recoveryBundle.activeSnapshot.documentRevision, 2);
    assert.deepEqual(activeSummary.nodeNames, ["Tekst 1"]);
    assert.equal(activeSummary.documentRevision, 2);
    assert.ok(recoveryBundle.committedFallback);
    const fallbackSummary = summarizeDocument(recoveryBundle.committedFallback.documentJson);
    assert.equal(recoveryBundle.committedFallback.storageRevision, 3);
    assert.equal(recoveryBundle.committedFallback.documentRevision, 2);
    assert.deepEqual(fallbackSummary.nodeNames, ["Frame 1"]);
    assert.equal(fallbackSummary.documentRevision, 2);
    const recoverySummary = {
      file: "rs06-recovery-export.json",
      suggestedFilename: download.suggestedFilename(),
      bundleType: recoveryBundle.bundleType,
      bundleVersion: recoveryBundle.bundleVersion,
      projectId: recoveryBundle.projectId,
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
    };
    recordStep("stale-tab-recovery-download", {
      ok: true,
      expected:
        "stale tab downloads its own unsaved Tekst 1 copy with durable Frame 1 fallback; no durable state changes",
      result: recoverySummary,
    });

    // Manual retry from the stale tab still must not overwrite.
    await pageB.getByRole("button", { name: "Zapisz", exact: true }).click();
    await sleep(50);
    await pageB.waitForFunction(() => {
      const button = [...document.querySelectorAll("button")].find(
        (item) => item.textContent?.trim() === "Zapisz",
      );
      return Boolean(
        button &&
          !button.disabled &&
          document.body.innerText.includes(
            "Konflikt kart: inna karta zapisała ten projekt. Lokalne zmiany są nadal otwarte.",
          ),
      );
    });
    await sleep(150);
    const durableAfterRetryRaw = await readStoredState(pageB, projectId);
    assert.equal(rawFingerprint(durableAfterRetryRaw), durableBeforeFingerprint);
    assert.equal(await pageB.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await pageB.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    assert.equal(await comparisonRegion.count(), 1);
    recordStep("stale-tab-retry-blocked", {
      ok: true,
      expected: "manual retry on stale tab stays in conflict and durable project, history, named points and journal remain unchanged",
      result: {
        alertVisible: await pageB
          .getByText(
            "Konflikt kart: inna karta zapisała ten projekt. Lokalne zmiany są nadal otwarte.",
          )
          .isVisible(),
        durableUnchanged: true,
        staleTabNodes: ["Tekst 1"],
      },
    });

    // Winner tab still shows its durable edit and does not receive an overwrite.
    assert.equal(await revision(pageA), 2);
    assert.equal(await pageA.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await pageA.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 0);

    // Reload stale tab: it opens the durable winner with the named point available.
    await pageB.reload({ waitUntil: "networkidle" });
    await pageB.getByRole("application", { name: "Design canvas" }).waitFor();
    await pageB.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(pageB), 2);
    assert.equal(await pageB.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 0);
    await pageB.getByRole("button", { name: "Historia", exact: true }).click();
    const pointOption = pageB.getByRole("option", { name: /Winner — rewizja 2/ });
    await pointOption.waitFor({ state: "attached" });
    const pointOptionText = await pointOption.textContent();
    await pageB.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    const durableFinalRaw = await readStoredState(pageB, projectId);
    assert.equal(rawFingerprint(durableFinalRaw), durableBeforeFingerprint);
    const durableFinal = summarizeStoredState(durableFinalRaw);
    assert.equal(durableFinal.documentRevision, 2);
    assert.deepEqual(durableFinal.nodeNames, ["Frame 1"]);
    assert.equal(durableFinal.nodeIds[0], frameNodeId);
    assert.equal(durableFinal.history?.namedPoints[0]?.name, "Winner");
    assert.equal(durableFinal.journal?.entryCount, 1);
    recordStep("reload-opens-durable-winner", {
      ok: true,
      expected:
        "reloading stale tab opens the durable winner (Frame 1), named point Winner stays available and journal remains intact",
      result: {
        revision: await revision(pageB),
        nodeNames: durableFinal.nodeNames,
        namedPointOption: pointOptionText,
        durable: durableFinal,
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
