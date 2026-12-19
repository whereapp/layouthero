import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs04-report.json");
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
  task: "RS04 / M1-10.02 branch history: named point B survives undo + C, reload, and copy as separate project",
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId; Historia named point and copy button; copy route /p/:copyProjectId/design/:pageId",
  account: "none (local project, no account or AI)",
  database: DB_NAME,
  chromium: null,
  revisionGraph: null,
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

async function readProjectKeys(page) {
  return page.evaluate(
    async ({ dbName }) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onerror = () => reject(request.error ?? new Error("open database failed"));
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["projects"], "readonly");
          const keysRequest = tx.objectStore("projects").getAllKeys();
          keysRequest.onsuccess = () => {
            const keys = keysRequest.result;
            tx.oncomplete = () => {
              db.close();
              resolve(keys);
            };
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error ?? new Error("keys transaction failed"));
          };
        };
      }),
    { dbName: DB_NAME },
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
              createdAt: point.createdAt,
              documentRevision: doc.documentRevision,
              pageId: doc.pageId,
              nodeNames: doc.nodeNames,
              nodeIds: doc.nodeIds,
            };
          }),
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs04-"));
  let context = null;
  try {
    const launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    const page = launched.page;
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { ok: true, version: report.chromium });

    // Create a real project through the normal UI route.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill("RS04 Branch");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    const designUrl = page.url();
    const sourceProjectId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    assert.equal(await revision(page), 1);

    // A (rev 1) -> B (rev 2): create Frame 1.
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 2);
    const storedB = await waitStored(
      page,
      sourceProjectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.nodeNames.includes("Frame 1") &&
        state.history?.past.length === 1 &&
        state.history.future.length === 0,
      "B saved with Frame 1 and past history",
    );
    const bNodeId = storedB.nodeIds[storedB.nodeNames.indexOf("Frame 1")];
    recordStep("edit-b-frame", {
      ok: true,
      expected: "A at revision 1 -> B at revision 2 with Frame 1",
      result: storedB,
      bNodeId,
    });

    // Name B in the existing History dialog; the named snapshot must persist immediately.
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    await page.getByLabel("Nazwa punktu").fill("B");
    await page.getByRole("button", { name: "Nazwij bieżący punkt", exact: true }).click();
    await page.getByText(/Nazwano punkt „B” przy rewizji 2/).waitFor();
    const namedBState = await waitStored(
      page,
      sourceProjectId,
      (state) =>
        state.documentRevision === 2 &&
        state.history?.namedPoints.length === 1 &&
        state.history.namedPoints[0]?.pointId === "point-2" &&
        state.history.namedPoints[0]?.name === "B" &&
        state.history.namedPoints[0]?.revision === 2 &&
        state.history.namedPoints[0]?.nodeNames.includes("Frame 1"),
      "named point B persisted at revision 2 with its own document snapshot",
    );
    assert.equal(namedBState.history.namedPoints[0].documentRevision, 2);
    assert.deepEqual(namedBState.history.namedPoints[0].nodeIds, [bNodeId]);
    assert.match(
      await page.getByRole("option", { name: /B — rewizja 2/ }).textContent(),
      /Frame 1|1 węzłów|1 węzły/,
    );
    await page.getByRole("button", { name: "Zamknij historię", exact: true }).click();
    recordStep("name-point-b", {
      ok: true,
      expected: "naming B stores point-2 snapshot (revision 2, Frame 1) separately in the history record",
      result: namedBState,
    });

    // Undo B -> A (rev 3), then edit C (rev 4): redo B must be disabled/cleared.
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.getByText("Cofnięto. Nowa rewizja 3.").waitFor();
    await page.getByText("No layers on this page.").waitFor();
    assert.equal(await page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), false);
    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 4);
    assert.equal(await page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const storedC = await waitStored(
      page,
      sourceProjectId,
      (state) =>
        state.documentRevision === 4 &&
        state.nodeNames.length === 1 &&
        state.nodeNames[0] === "Tekst 1" &&
        state.history?.future.length === 0 &&
        state.history.namedPoints.length === 1 &&
        state.history.namedPoints[0]?.name === "B" &&
        state.history.namedPoints[0]?.revision === 2 &&
        state.history.namedPoints[0]?.nodeNames[0] === "Frame 1",
      "C saved at revision 4 with future cleared and named point B preserved",
    );
    assert.equal(storedC.history.namedPoints[0].documentRevision, 2);
    assert.equal(storedC.history.namedPoints[0].nodeIds[0], bNodeId);
    report.revisionGraph = {
      nodes: [
        { revision: 1, label: "A", content: "empty page" },
        { revision: 2, label: "B", content: "Frame 1", namedPoint: "point-2", nodeId: bNodeId },
        { revision: 3, label: "A after undo", content: "empty page", future: "would be B before C" },
        { revision: 4, label: "C", content: "Tekst 1", future: "cleared", namedPointStillAvailable: "B" },
      ],
      branches: [
        { from: 1, to: 2, label: "A -> B", target: "Frame 1" },
        { from: 2, to: 3, label: "undo B -> A", target: "empty page" },
        { from: 3, to: 4, label: "new edit C", target: "Tekst 1; redo B disabled" },
        { from: "named B", to: "copy project", label: "copy point-2", target: "new identity, Frame 1, stable node IDs" },
      ],
    };
    recordStep("undo-then-edit-c", {
      ok: true,
      expected: "undo to A at revision 3, then new edit C at revision 4 clears future; named B stays in namedPoints",
      result: storedC,
    });

    // Reload the real page and verify C + named B survive.
    await page.reload({ waitUntil: "networkidle" });
    await canvas.waitFor();
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 4);
    assert.equal(await page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Cofnij", exact: true }).isDisabled(), false);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    assert.equal(await page.getByText(/Historia sprzed ponownego otwarcia/).count(), 0);
    const pointSelect = page.getByLabel("Nazwany punkt");
    await pointSelect.waitFor();
    const pointOption = page.getByRole("option", { name: /B — rewizja 2/ });
    await pointOption.waitFor({ state: "attached" });
    await pointSelect.selectOption("point-2");
    recordStep("reload-after-c", {
      ok: true,
      expected: "after reload: revision 4 Tekst 1 shown, Frame 1 absent, Ponów disabled, named point B option available",
      result: {
        revision: await revision(page),
        redoDisabled: await page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(),
        frameCount: await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(),
        pointBText: await pointOption.textContent(),
        stored: storedC,
      },
    });

    // Open B through History UI as a separate project copy.
    const sourceBeforeCopyRaw = await readStoredState(page, sourceProjectId);
    const sourceBeforeCopy = summarizeStoredState(sourceBeforeCopyRaw);
    await page.getByRole("button", { name: "Otwórz jako kopię projektu", exact: true }).click();
    await page.waitForURL((url) => {
      const pathname = url.pathname;
      return /^\/p\/[^/]+\/design\/[^/]+$/.test(pathname) && pathname !== new URL(designUrl).pathname;
    });
    const copyUrl = page.url();
    const copyProjectId = decodeURIComponent(new URL(copyUrl).pathname.split("/")[2]);
    assert.notEqual(copyProjectId, sourceProjectId);
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Ponów", exact: true }).isDisabled(), true);
    const storedCopy = await waitStored(
      page,
      copyProjectId,
      (state) =>
        state.projectId === copyProjectId &&
        state.storageRevision === 1 &&
        state.documentRevision === 1 &&
        state.nodeNames.length === 1 &&
        state.nodeNames[0] === "Frame 1" &&
        state.nodeIds[0] === bNodeId &&
        state.history === null,
      "copied project saved at revision 1 with Frame 1, stable node ID, new identity and no history",
    );
    assert.notEqual(storedCopy.projectId, sourceProjectId);
    assert.notEqual(storedCopy.documentId, sourceBeforeCopy.documentId);
    assert.equal(storedCopy.title, "RS04 Branch — B");
    assert.equal(storedCopy.pageId, sourceBeforeCopy.pageId);
    assert.deepEqual(storedCopy.nodeIds, [bNodeId]);
    assert.equal(storedCopy.history, null);
    assert.deepEqual(storedCopy.nodeNames, ["Frame 1"]);
    const projectKeys = await readProjectKeys(page);
    assert.ok(projectKeys.includes(sourceProjectId));
    assert.ok(projectKeys.includes(copyProjectId));
    assert.equal(projectKeys.length, 2);
    recordStep("copy-named-b-as-new-project", {
      ok: true,
      expected:
        "copy B via History UI: new project/document IDs, revision 1, Frame 1, stable node ID, no Tekst 1, no history replay",
      result: { copyUrl, copyProjectId, stored: storedCopy, projectKeys },
    });

    // Reload the copy and verify it persists as its own project.
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 0);
    const storedCopyAfterReload = await waitStored(
      page,
      copyProjectId,
      (state) =>
        state.storageRevision === 1 &&
        state.documentRevision === 1 &&
        state.nodeIds[0] === bNodeId &&
        state.nodeNames[0] === "Frame 1" &&
        state.history === null,
      "copy reload keeps revision 1, Frame 1, stable node ID and new identity",
    );
    recordStep("reload-copy", {
      ok: true,
      expected: "reloading the copy still shows Frame 1 at revision 1 with the same new identity and node ID",
      result: storedCopyAfterReload,
    });

    // Original C must be untouched by copying B.
    const sourceAfterCopy = await waitStored(
      page,
      sourceProjectId,
      (state) =>
        state.storageRevision === sourceBeforeCopy.storageRevision &&
        state.documentRevision === 4 &&
        state.nodeNames.length === 1 &&
        state.nodeNames[0] === "Tekst 1" &&
        state.history?.future.length === 0 &&
        state.history.namedPoints.length === 1 &&
        state.history.namedPoints[0]?.name === "B" &&
        state.history.namedPoints[0]?.revision === 2 &&
        state.history.namedPoints[0]?.nodeIds[0] === bNodeId,
      "original C unchanged after copying B",
    );
    assert.equal(sourceAfterCopy.storageRevision, sourceBeforeCopy.storageRevision);
    assert.equal(sourceAfterCopy.documentId, sourceBeforeCopy.documentId);
    recordStep("original-c-isolation", {
      ok: true,
      expected:
        "original project stays on C (revision 4, Tekst 1, storageRevision unchanged, future empty, named B unchanged); B was never replayed on C",
      result: { beforeCopy: sourceBeforeCopy, afterCopy: sourceAfterCopy },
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
