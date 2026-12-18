// Local genuine-Chromium product proof for V4 M1-10.02.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-10.02/browser-smoke.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1 with the real WASM renderer and
// IndexedDB in a persistent Chromium profile. No account, no external network,
// no paid services, no forced clicks, no custom short timeouts.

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
const projectTitle = "M1-10.02 History Compare and Restore";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  schema: "layouthero-m1-10.02-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran on the M1-10.02 implementation in the working tree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  wasmBytes: 0,
  viewport: { width: 1440, height: 900 },
  account: "none",
  network: { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] },
  clickPolicy: {
    forced: false,
    customShortTimeouts: false,
    note: "All clicks and keyboard input use real Playwright input without force; default timeouts only.",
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

async function launchProfile(chromium, executablePath, userDataDir, serverUrl, errors, routes) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: true,
    viewport: report.viewport,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachPageTracking(page, serverUrl, errors, routes);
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

const nodeIdValue = (node) => (typeof node?.id === "string" ? node.id : node?.id?.value ?? null);

function summarizeStoredState(state) {
  const documentJson = state.project ? JSON.parse(state.project.documentJson) : null;
  const summarizeEntry = (entry) => {
    const document = JSON.parse(entry.documentJson);
    return {
      targetRevision: entry.targetRevision,
      documentRevision: document.manifest.revision,
      nodeNames: document.manifest.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
      nodeIds: document.manifest.pages?.[0]?.nodes?.map(nodeIdValue) ?? [],
    };
  };
  return {
    dbVersion: state.version,
    stores: state.stores,
    storageRevision: state.project?.storageRevision ?? null,
    documentRevision: documentJson?.manifest.revision ?? null,
    nodeNames: documentJson?.manifest.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
    nodeIds: documentJson?.manifest.pages?.[0]?.nodes?.map(nodeIdValue) ?? [],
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
  throw new Error(
    `Timed out waiting for stored state: ${label}; last=${JSON.stringify(summarizeStoredState(last))}`,
  );
}

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).first().textContent();
  return Number(String(text).replace("Revision ", ""));
}

async function run() {
  const distWasm = path.join(distDir, "lh_adapter.wasm");
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  assert.ok(fs.existsSync(distWasm), `missing ${distWasm}`);
  report.wasmBytes = fs.statSync(distWasm).size;
  fs.mkdirSync(screenshotsDir, { recursive: true });

  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  report.chromiumPath = executablePath;
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const errors = { externalRequests: [], consoleErrors: [], pageErrors: [], failedUrls: [] };
  const routes = [];
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-m1-10-02-"));
  let context = null;
  try {
    let launched = await launchProfile(
      chromium,
      executablePath,
      profile,
      server.url,
      errors,
      routes,
    );
    context = launched.context;
    let page = launched.page;
    report.chromium = context.browser()?.version() ?? null;
    recordStep("chromium-launch", { version: report.chromium, profile: "fresh persistent profile" });

    async function shot(file) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      const target = path.join(screenshotsDir, file);
      await page.screenshot({ path: target, fullPage: false });
      const rel = `screenshots/${file}`;
      report.screenshots.push(rel);
      return rel;
    }

    const canvas = page.getByRole("application", { name: "Design canvas" });
    const historyButton = page.getByRole("button", { name: "Historia", exact: true });
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill(projectTitle);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await canvas.waitFor();
    const designUrl = page.url();
    const projectId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    assert.equal(await revision(page), 1);
    const storedA = await waitStored(
      page,
      projectId,
      (state) => state.storageRevision === 1 && state.documentRevision === 1 && state.nodeNames.length === 0,
      "project A at revision 1",
    );
    recordStep("project-created-at-a-revision-1", {
      projectId,
      designUrl,
      revision: 1,
      expected: "A is an empty document at revision 1 saved durably",
      stored: storedA,
    });

    // Build B at revision 2 by creating Frame 1 with the real keyboard path.
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 2);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const storedB = await waitStored(
      page,
      projectId,
      (state) =>
        state.storageRevision === 2 &&
        state.documentRevision === 2 &&
        state.history?.storageRevision === 2 &&
        state.history.past.length === 1 &&
        state.history.past[0]?.targetRevision === 1 &&
        state.history.future.length === 0 &&
        state.nodeNames.includes("Frame 1"),
      "B revision 2 with durable past revision 1",
    );
    const bNodeId = storedB.nodeIds[0];
    assert.ok(bNodeId);
    recordStep("created-b-as-revision-2-with-frame-1", {
      revision: 2,
      bNodeId,
      expected: "A -> B creates Frame 1 and saves B with durable past snapshot A in the same record",
      stored: storedB,
    });

    // Compare A vs B read-only: the dialog preview must not touch document, history, or autosave.
    await historyButton.click();
    const dialog = page.getByRole("dialog", { name: "Historia" });
    const compare = dialog.getByLabel("Porównanie rewizji");
    await dialog.getByRole("button", { name: /Rewizja 1:/ }).waitFor();
    await dialog.getByRole("button", { name: /Rewizja 2:/ }).waitFor();
    const storedBeforePreview = summarizeStoredState(await readStoredState(page, projectId));
    await dialog.getByRole("button", { name: /Rewizja 1:/ }).click();
    await dialog.getByText(/Tylko w bieżącej: Frame 1/).waitFor();
    const compareAB = (await compare.textContent())?.trim() ?? "";
    assert.match(compareAB, /Porównanie: bieżąca rewizja 2/);
    assert.match(compareAB, /rewizja 1/);
    assert.equal(await revision(page), 2);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await sleep(700);
    const storedAfterPreview = summarizeStoredState(await readStoredState(page, projectId));
    assert.deepEqual(storedAfterPreview, storedBeforePreview, "preview must not autosave or mutate history");
    assert.equal(await revision(page), 2);
    const compareShot = await shot("01-history-compare-a-vs-b.png");
    recordStep("compare-a-vs-b-preview-is-read-only-and-uses-stored-snapshots", {
      compareText: compareAB,
      expected:
        "compare shows actual A/B snapshot difference from stored history; after waiting beyond autosave debounce document revision, IndexedDB document, and durable history stay identical",
      revisionBefore: 2,
      revisionAfter: 2,
      storedUnchanged: true,
      stored: storedAfterPreview,
      screenshot: compareShot,
    });

    // Restore A into a new monotonically numbered C at revision 3.
    await dialog.getByRole("button", { name: "Przywróć zaznaczony punkt" }).click();
    await dialog.getByText("Przywrócono rewizję 1 jako nową rewizję 3.").waitFor();
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const storedC = await waitStored(
      page,
      projectId,
      (state) =>
        state.storageRevision === 3 &&
        state.documentRevision === 3 &&
        state.nodeNames.length === 0 &&
        state.history?.storageRevision === 3 &&
        state.history.past.map((entry) => entry.targetRevision).join(",") === "1,2" &&
        state.history.past.find((entry) => entry.targetRevision === 2)?.nodeIds[0] === bNodeId,
      "restored A as revision 3 with B retained in durable past",
    );
    const cShot = await shot("02-restored-a-as-c-revision-3.png");
    recordStep("restore-a-as-new-revision-3-keeps-b-snapshot-intact", {
      revisionBefore: 2,
      revisionAfter: 3,
      monotonicNewRevision: true,
      bNodeId,
      expected:
        "A is restored as new revision 3 (not revision 1 reused); B remains in durable past with the same Frame 1 node id and content",
      stored: storedC,
      screenshot: cShot,
    });
    await dialog.getByRole("button", { name: "Zamknij historię" }).click();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();

    // Real process restart: close the persistent Chromium context and reopen the same profile.
    const firstBrowser = context.browser();
    await context.close();
    assert.equal(firstBrowser?.isConnected() ?? false, false);
    context = null;
    await sleep(300);
    recordStep("browser-context-closed-for-real-restart", {
      expected: "persistent Chromium context closes and ends the first browser process",
      firstProcessConnected: false,
      profileReused: true,
    });

    launched = await launchProfile(chromium, executablePath, profile, server.url, errors, routes);
    context = launched.context;
    page = launched.page;
    await page.goto(designUrl, { waitUntil: "networkidle" });
    const reopenedCanvas = page.getByRole("application", { name: "Design canvas" });
    await reopenedCanvas.waitFor();
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    assert.equal(await page.getByText(/Historia sprzed ponownego otwarcia/).count(), 0);
    const storedAfterRestart = summarizeStoredState(await readStoredState(page, projectId));
    assert.deepEqual(storedAfterRestart, storedC, "restart must reload the same C and durable history");
    await page.getByRole("button", { name: "Historia", exact: true }).click();
    const reopenedDialog = page.getByRole("dialog", { name: "Historia" });
    const reopenedCompare = reopenedDialog.getByLabel("Porównanie rewizji");
    await reopenedDialog.getByRole("button", { name: /Rewizja 1:/ }).waitFor();
    await reopenedDialog.getByRole("button", { name: /Rewizja 2:/ }).waitFor();
    await reopenedDialog.getByRole("button", { name: /Rewizja 3:/ }).waitFor();
    assert.equal(await reopenedDialog.getByText(/Historia sprzed ponownego otwarcia/).count(), 0);
    const durableHistoryShot = await shot("03-after-restart-durable-history.png");
    recordStep("after-real-restart-durable-history-lists-b-and-c", {
      revision: 3,
      revisionButtonsVisible: ["Rewizja 1", "Rewizja 2", "Rewizja 3"],
      expected: "after a real browser process restart, C revision 3 opens cleanly and History lists durable rev 1, B rev 2, and C rev 3",
      stored: storedAfterRestart,
      screenshot: durableHistoryShot,
    });

    // Preview B after restart: still read-only, and B content is intact.
    const beforeBPreview = summarizeStoredState(await readStoredState(page, projectId));
    await reopenedDialog.getByRole("button", { name: /Rewizja 2:/ }).click();
    await reopenedDialog.getByText(/Tylko w wybranej: Frame 1/).waitFor();
    const compareBC = (await reopenedCompare.textContent())?.trim() ?? "";
    assert.match(compareBC, /Porównanie: bieżąca rewizja 3/);
    assert.match(compareBC, /rewizja 2/);
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    await sleep(700);
    const afterBPreview = summarizeStoredState(await readStoredState(page, projectId));
    assert.deepEqual(afterBPreview, beforeBPreview, "post-restart preview must stay read-only");
    assert.equal(await revision(page), 3);
    const previewBShot = await shot("04-after-restart-compare-b-preview.png");
    recordStep("after-restart-b-is-reachable-and-previewed-read-only", {
      compareText: compareBC,
      expected:
        "selecting durable B rev 2 after restart shows its stored snapshot difference vs current C rev 3 without mutating document/history/autosave",
      storedUnchanged: true,
      stored: afterBPreview,
      screenshot: previewBShot,
    });

    // Restore B from durable history as new revision 4 and verify its node id/content stays intact.
    await reopenedDialog.getByRole("button", { name: "Przywróć zaznaczony punkt" }).click();
    await reopenedDialog.getByText("Przywrócono rewizję 2 jako nową rewizję 4.").waitFor();
    assert.equal(await revision(page), 4);
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    const storedD = await waitStored(
      page,
      projectId,
      (state) =>
        state.storageRevision === 4 &&
        state.documentRevision === 4 &&
        state.nodeNames.join(",") === "Frame 1" &&
        state.nodeIds[0] === bNodeId &&
        state.history?.storageRevision === 4 &&
        state.history.past.map((entry) => entry.targetRevision).join(",") === "1,2,3" &&
        state.history.future.length === 0,
      "restored B as revision 4 with intact node id",
    );
    const dShot = await shot("05-restored-b-as-revision-4.png");
    recordStep("restore-b-after-restart-as-new-revision-4-intact", {
      revisionBefore: 3,
      revisionAfter: 4,
      bNodeId,
      expected: "restoring durable B creates new revision 4 with the same Frame 1 node id and clears redo future",
      stored: storedD,
      screenshot: dShot,
    });

    // Separate project copy from a named point must not mutate the original project.
    await reopenedDialog.getByLabel("Nazwa punktu").fill("B po restarcie");
    await reopenedDialog.getByRole("button", { name: "Nazwij bieżący punkt" }).click();
    const pointOption = reopenedDialog.getByRole("option", { name: /B po restarcie — rewizja 4/ });
    await pointOption.waitFor({ state: "attached" });
    const originalBeforeCopy = summarizeStoredState(await readStoredState(page, projectId));
    const pointId = await pointOption.getAttribute("value");
    assert.ok(pointId);
    await reopenedDialog.getByLabel("Nazwany punkt").selectOption(pointId);
    await reopenedDialog.getByRole("button", { name: "Otwórz jako kopię projektu" }).click();
    await page.waitForURL(
      (url) => url.pathname.startsWith("/p/") && !url.pathname.startsWith(`/p/${projectId}/`),
      { timeout: 10_000 },
    );
    const copiedProjectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
    assert.notEqual(copiedProjectId, projectId);
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 1);
    const copiedStored = await waitStored(
      page,
      copiedProjectId,
      (state) => state.storageRevision === 1 && state.nodeNames.join(",") === "Frame 1",
      "copied project revision 1 with Frame 1",
    );
    assert.equal(copiedStored.nodeIds[0], bNodeId);
    assert.equal(copiedStored.history, null);
    const originalAfterCopy = summarizeStoredState(await readStoredState(page, projectId));
    assert.deepEqual(originalAfterCopy, originalBeforeCopy, "opening a named-point copy must not change the original");
    recordStep("named-point-opens-as-separate-project-copy", {
      originalProjectId: projectId,
      copiedProjectId,
      expected:
        "named point copies Frame 1 into a new revision-1 project with no history; original project and its history stay identical",
      copied: copiedStored,
      originalUnchanged: true,
    });

    // Return to the original project and prove undo semantics after restoring B.
    await page.goto(designUrl, { waitUntil: "networkidle" });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 4);
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.getByText("Cofnięto. Nowa rewizja 5.").waitFor();
    assert.equal(await revision(page), 5);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const storedUndo = await waitStored(
      page,
      projectId,
      (state) =>
        state.documentRevision === 5 &&
        state.nodeNames.length === 0 &&
        state.history?.storageRevision === state.storageRevision &&
        state.history.past.map((entry) => entry.targetRevision).join(",") === "1,2" &&
        state.history.future.length === 1 &&
        state.history.future[0]?.targetRevision === 4 &&
        state.history.future[0]?.nodeIds[0] === bNodeId,
      "undo after restore returns C as revision 5 and keeps B in future",
    );
    const undoShot = await shot("06-undo-after-restore-returns-c.png");
    recordStep("undo-after-restored-b-creates-revision-5-c-and-keeps-redo", {
      revisionBefore: 4,
      revisionAfter: 5,
      expected:
        "Cofnij consumes the stored C snapshot as new revision 5 (no Frame 1) and stores B rev 4 in durable future for redo",
      stored: storedUndo,
      screenshot: undoShot,
    });

    await context.close();
    context = null;

    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = errors.failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(errors.externalRequests, []);
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);
    report.routeObserved = routes;
    report.network = errors;
    report.serverMisses = server.misses;
    report.ok = true;
    report.finishedAt = new Date().toISOString();
  } catch (error) {
    report.error = error instanceof Error ? `${error.stack ?? error.message}` : String(error);
    throw error;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(profile, { recursive: true, force: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

await run();
