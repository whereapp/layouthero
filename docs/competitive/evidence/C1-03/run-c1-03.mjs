/**
 * C1-03 evidence runner.
 *
 * Real surfaces:
 * - native `lh-cli` (unchanged CLI source) for apply / conflict / crash
 * - production web build in a separate directory, driven in Chromium
 * - the same storage and command modules the UI bundles, in Chromium, for
 *   malformed batches, stale revisions, injected IndexedDB aborts, and one
 *   real browser-process SIGKILL
 *
 * Hash: SHA-256 of UTF-8 `semantic_snapshot_json` (canonical JSON with
 * manifest.created_at and manifest.updated_at removed).
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../../..");
const FIXTURE = path.join(HERE, "fixture.json");
const BATCH_RENAME = path.join(HERE, "batch-rename.json");
const BATCH_MALFORMED = path.join(HERE, "batch-malformed.json");
const BATCH_INVALID = path.join(HERE, "batch-invalid.json");
const BROWSER_DIST = process.env.C1_03_BROWSER_DIST || path.join(os.tmpdir(), "lh-c1-03-browser");
const CLI = path.join(REPO, "target/debug/lh-cli");
const SNAPSHOT = path.join(REPO, "target/debug/lh-snapshot");
const PHASES = ["after_create", "after_write", "after_sync", "before_rename"];
const CRASH_ROUNDS = process.env.C1_03_CRASH_ROUNDS ? Number(process.env.C1_03_CRASH_ROUNDS) : 100;

const require = createRequire(path.join(REPO, "package.json"));

function findChromium() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  const root = path.join(os.homedir(), ".cache/ms-playwright");
  if (!fs.existsSync(root)) return undefined;
  const hits = fs.readdirSync(root)
    .filter((name) => name.startsWith("chromium-"))
    .map((name) => path.join(root, name, "chrome-linux64", "chrome"))
    .filter((file) => fs.existsSync(file))
    .sort();
  return hits.at(-1);
}

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function withoutRevision(json) {
  return json.replace(/"revision":\d+/, '"revision":0');
}

function semanticHash(file) {
  const result = spawnSync(SNAPSHOT, [file], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`lh-snapshot ${file} failed: ${result.stderr}`);
  }
  const json = result.stdout.replace(/\n$/, "");
  return { json, sha256: sha256(json) };
}

function copyFixture(dir, batchFile = BATCH_RENAME, name = "document.json") {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.copyFileSync(FIXTURE, file);
  fs.copyFileSync(batchFile, path.join(dir, "batch.json"));
  return file;
}

function runCli(dir, args, extraEnv = {}) {
  const result = spawnSync(CLI, ["--root", dir, "--json", ...args], {
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
  });
  return {
    exitCode: result.status,
    signal: result.signal,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function terminationOf(exitCode, signal, stderr) {
  if (signal) {
    return { kind: "signal", signal, exitCode: null, injectedAbort: false };
  }
  return {
    kind: "exit",
    signal: null,
    exitCode,
    injectedAbort: stderr.includes("injected abort"),
  };
}

function waitForFile(file, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (fs.existsSync(file)) {
        clearInterval(timer);
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`timed out waiting for ${file}`));
      }
    }, 20);
  });
}

function holdAndKill(dir, phase) {
  const marker = path.join(dir, "probe-ready");
  const child = spawn(CLI, ["--root", dir, "--json", "apply", path.join(dir, "document.json"), "--batch", path.join(dir, "batch.json")], {
    env: {
      ...process.env,
      LH_DURABILITY_PROBE: `hold:${phase}`,
      LH_DURABILITY_HOLD_MARKER: marker,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  return waitForFile(marker, 5000).then(
    () =>
      new Promise((resolve) => {
        child.once("exit", (exitCode, signal) => {
          resolve({ exitCode, signal, stdout, stderr, markerSeen: true });
        });
        process.kill(child.pid, "SIGKILL");
      }),
    async (error) => {
      if (!child.killed) process.kill(child.pid, "SIGKILL");
      await new Promise((resolve) => child.once("exit", resolve));
      throw error;
    },
  );
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".wasm")) return "application/wasm";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}

function serveSpa(root, port) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const decoded = decodeURIComponent(url.pathname);
    let file = path.join(root, decoded);
    if (!file.startsWith(root)) {
      response.writeHead(403);
      response.end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(root, "index.html");
    }
    response.writeHead(200, { "content-type": contentType(file) });
    fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

function projectRecord(projectId, documentJson) {
  const now = "2026-12-17T00:00:00.000Z";
  return {
    schemaVersion: 1,
    projectId,
    documentId: "doc-c103",
    title: "Canonical",
    formatVersion: 1,
    storageRevision: 1,
    documentRevision: 1,
    documentJson,
    writerTabId: "seed",
    createdAt: now,
    updatedAt: now,
  };
}

async function seedProject(page, projectId, documentJson) {
  await page.evaluate(async ({ project, checkpoint }) => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("layouthero-checkpoints", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("projects")) {
          const store = db.createObjectStore("projects", { keyPath: "projectId" });
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("checkpoints")) {
          const store = db.createObjectStore("checkpoints", { keyPath: "checkpointKey" });
          store.createIndex("projectId", "projectId", { unique: false });
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["projects", "checkpoints"], "readwrite");
        tx.objectStore("projects").put(project);
        tx.objectStore("checkpoints").put(checkpoint);
        tx.oncomplete = () => resolve(undefined);
        tx.onerror = () => reject(tx.error);
      };
    });
  }, {
    project: projectRecord(projectId, documentJson),
    checkpoint: {
      checkpointKey: `${projectId}:1`,
      schemaVersion: 1,
      projectId,
      documentId: "doc-c103",
      storageRevision: 1,
      documentRevision: 1,
      documentJson,
      writerTabId: "seed",
      createdAt: "2026-12-17T00:00:00.000Z",
    },
  });
}

async function readProjectJson(page, projectId) {
  return page.evaluate(async (id) => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("layouthero-checkpoints", 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("projects", "readonly");
        const get = tx.objectStore("projects").get(id);
        get.onsuccess = () => resolve(get.result?.documentJson ?? null);
        get.onerror = () => reject(get.error);
      };
    });
  }, projectId);
}

async function setReactInput(locator, value) {
  await locator.click();
  await locator.press("ControlOrMeta+a");
  await locator.page().keyboard.insertText(value);
}

async function waitStoredRevision(page, projectId, revision) {
  await page.getByText(`Revision ${revision}`).waitFor({ timeout: 10000 });
  const save = page.getByRole("button", { name: "Zapisz" });
  if (await save.isEnabled()) await save.click();
  await page.waitForFunction(({ projectId: id, revision: rev }) => {
    return new Promise((resolve) => {
      const request = indexedDB.open("layouthero-checkpoints", 1);
      request.onerror = () => resolve(false);
      request.onsuccess = () => {
        const get = request.result.transaction("projects", "readonly").objectStore("projects").get(id);
        get.onsuccess = () => {
          const json = get.result?.documentJson ?? "";
          resolve(new RegExp(`"revision":${rev}(?!\\d)`).test(json));
        };
        get.onerror = () => resolve(false);
      };
    });
  }, { projectId, revision }, { timeout: 10000 });
}

async function renameOnce(page, projectId, name, revision) {
  await page.getByRole("treeitem", { name: "Root, frame" }).click();
  const nameField = page.getByLabel("Nazwa");
  await nameField.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const input = document.querySelector("input.lh-inspector-input");
    return input instanceof HTMLInputElement && !input.disabled && input.value === "Root";
  });
  await setReactInput(nameField, name);
  await waitStoredRevision(page, projectId, revision);
}

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "lh-c1-03-"));
  const cliDir = path.join(work, "cli-parity");
  const cliFile = copyFixture(cliDir);
  const before = semanticHash(cliFile);

  const applied = runCli(cliDir, ["apply", path.join(cliDir, "document.json"), "--batch", path.join(cliDir, "batch.json")]);
  if (applied.exitCode !== 0) {
    throw new Error(`CLI apply failed: ${applied.stderr}`);
  }
  const afterCli = semanticHash(cliFile);
  if (afterCli.sha256 === before.sha256) {
    throw new Error("CLI apply did not change the semantic snapshot");
  }

  const malformedDir = path.join(work, "malformed");
  const malformedFile = copyFixture(malformedDir, BATCH_MALFORMED);
  const malformedBefore = fs.readFileSync(malformedFile);
  const malformed = runCli(malformedDir, ["apply", path.join(malformedDir, "document.json"), "--batch", path.join(malformedDir, "batch.json")]);
  fs.copyFileSync(BATCH_INVALID, path.join(malformedDir, "invalid.json"));
  const invalid = runCli(malformedDir, ["apply", path.join(malformedDir, "document.json"), "--batch", path.join(malformedDir, "invalid.json")]);
  const malformedAfter = fs.readFileSync(malformedFile);

  const staleDir = path.join(work, "stale");
  copyFixture(staleDir);
  const staleFirst = runCli(staleDir, ["apply", path.join(staleDir, "document.json"), "--batch", path.join(staleDir, "batch.json")]);
  const staleHash = semanticHash(path.join(staleDir, "document.json"));
  const stale = runCli(staleDir, ["apply", path.join(staleDir, "document.json"), "--expected", "1", "--batch", path.join(staleDir, "batch.json")]);
  const staleStill = semanticHash(path.join(staleDir, "document.json"));

  const undoDir = path.join(work, "undo");
  copyFixture(undoDir);
  runCli(undoDir, ["apply", path.join(undoDir, "document.json"), "--batch", path.join(undoDir, "batch.json")]);
  const undo = runCli(undoDir, ["undo", path.join(undoDir, "document.json")]);
  const undoHash = semanticHash(path.join(undoDir, "document.json"));

  const raceDir = path.join(work, "race");
  copyFixture(raceDir);
  const left = spawn(CLI, ["--root", raceDir, "--json", "apply", path.join(raceDir, "document.json"), "--batch", path.join(raceDir, "batch.json")], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const right = spawn(CLI, ["--root", raceDir, "--json", "apply", path.join(raceDir, "document.json"), "--batch", path.join(raceDir, "batch.json")], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const collect = (child) =>
    new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      child.once("close", (exitCode, signal) => resolve({ exitCode, signal, stdout, stderr }));
    });
  const [raceA, raceB] = await Promise.all([collect(left), collect(right)]);
  const raceHash = semanticHash(path.join(raceDir, "document.json"));
  const winners = [raceA, raceB].filter((item) => item.exitCode === 0).length;
  const conflicts = [raceA, raceB].filter((item) => item.stderr.includes("REVISION_CONFLICT")).length;

  const crashRounds = [];
  for (let round = 1; round <= CRASH_ROUNDS; round += 1) {
    const phase = PHASES[(round - 1) % PHASES.length];
    const dir = path.join(work, `crash-${round}`);
    const file = copyFixture(dir);
    const original = semanticHash(file);
    const killed = await holdAndKill(dir, phase);
    const recovered = semanticHash(file);
    const termination = terminationOf(killed.exitCode, killed.signal, killed.stderr);
    crashRounds.push({
      round,
      phase,
      termination,
      recoveredMatchesPrevious: recovered.sha256 === original.sha256,
      publishedNewSnapshot: recovered.sha256 === afterCli.sha256,
    });
    if (termination.kind !== "signal" || termination.signal !== "SIGKILL" || recovered.sha256 !== original.sha256) {
      throw new Error(`crash round ${round} did not keep the previous snapshot under SIGKILL: ${JSON.stringify(crashRounds.at(-1))}`);
    }
  }

  const injectedAborts = [];
  for (const phase of PHASES) {
    const dir = path.join(work, `abort-${phase}`);
    const file = copyFixture(dir);
    const original = semanticHash(file);
    const aborted = runCli(dir, ["apply", path.join(dir, "document.json"), "--batch", path.join(dir, "batch.json")], {
      LH_DURABILITY_PROBE: `abort:${phase}`,
    });
    const recovered = semanticHash(file);
    const termination = terminationOf(aborted.exitCode, aborted.signal, aborted.stderr);
    injectedAborts.push({
      phase,
      termination,
      recoveredMatchesPrevious: recovered.sha256 === original.sha256,
    });
    if (termination.kind !== "exit" || !termination.injectedAbort || recovered.sha256 !== original.sha256) {
      throw new Error(`injected abort at ${phase} was not a live-process failure: ${JSON.stringify(injectedAborts.at(-1))} ${aborted.stderr}`);
    }
  }

  const build = spawnSync(
    "pnpm",
    ["--dir", path.join(REPO, "apps/web"), "exec", "vite", "build", "--outDir", BROWSER_DIST, "--emptyOutDir"],
    { encoding: "utf8", cwd: REPO },
  );
  if (build.status !== 0) {
    throw new Error(`browser build failed: ${build.stderr || build.stdout}`);
  }

  const playwright = require("playwright");
  const port = await freePort();
  const server = await serveSpa(BROWSER_DIST, port);
  const baseUrl = `http://127.0.0.1:${port}`;
  const chromiumPath = findChromium();
  if (!chromiumPath) throw new Error("No Chromium binary. Set CHROMIUM_PATH.");
  const launchOptions = { headless: true, executablePath: chromiumPath };
  const browser = await playwright.chromium.launch(launchOptions);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const documentJson = fs.readFileSync(FIXTURE, "utf8");
  const uiPage = await context.newPage();
  await uiPage.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await seedProject(uiPage, "proj-c103", documentJson);
  await uiPage.goto(`${baseUrl}/p/proj-c103/design/page-c103`, { waitUntil: "domcontentloaded" });
  try {
    await uiPage.getByRole("treeitem", { name: "Root, frame" }).waitFor({ timeout: 15000 });
  } catch (error) {
    const text = await uiPage.locator("body").innerText().catch(() => "");
    throw new Error(`${error.message}\nURL ${uiPage.url()}\n${text.slice(0, 2000)}`);
  }
  await renameOnce(uiPage, "proj-c103", "Canonical Hero", 2);
  const uiSaved = await readProjectJson(uiPage, "proj-c103");
  const uiFile = path.join(work, "ui-saved.json");
  fs.writeFileSync(uiFile, uiSaved);
  const afterUi = semanticHash(uiFile);

  await uiPage.getByRole("button", { name: "Cofnij" }).click();
  await waitStoredRevision(uiPage, "proj-c103", 3);
  const undoneName = await uiPage.getByLabel("Nazwa").inputValue();
  const undoneJson = await readProjectJson(uiPage, "proj-c103");
  const undoneFile = path.join(work, "ui-undone.json");
  fs.writeFileSync(undoneFile, undoneJson);
  const afterUndo = semanticHash(undoneFile);

  await uiPage.getByRole("button", { name: "Ponów" }).click();
  await waitStoredRevision(uiPage, "proj-c103", 4);
  const redoneJson = await readProjectJson(uiPage, "proj-c103");
  const redoneFile = path.join(work, "ui-redone.json");
  fs.writeFileSync(redoneFile, redoneJson);
  const afterRedo = semanticHash(redoneFile);

  const tabA = await context.newPage();
  const tabB = await context.newPage();
  const tabDocument = JSON.stringify({
    ...JSON.parse(documentJson),
    manifest: { ...JSON.parse(documentJson).manifest, project_id: "proj-c103-tabs" },
  });
  await tabA.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await seedProject(tabA, "proj-c103-tabs", tabDocument);
  await tabA.goto(`${baseUrl}/p/proj-c103-tabs/design/page-c103`, { waitUntil: "domcontentloaded" });
  await tabB.goto(`${baseUrl}/p/proj-c103-tabs/design/page-c103`, { waitUntil: "domcontentloaded" });
  await tabA.getByRole("treeitem", { name: "Root, frame" }).waitFor();
  await tabB.getByRole("treeitem", { name: "Root, frame" }).waitFor();
  await tabA.getByRole("treeitem", { name: "Root, frame" }).click();
  await tabA.waitForFunction(() => {
    const input = document.querySelector("input.lh-inspector-input");
    return input instanceof HTMLInputElement && !input.disabled && input.value === "Root";
  });
  await setReactInput(tabA.getByLabel("Nazwa"), "Writer A");
  await waitStoredRevision(tabA, "proj-c103-tabs", 2);
  await tabB.getByRole("treeitem", { name: "Root, frame" }).click();
  await tabB.waitForFunction(() => {
    const input = document.querySelector("input.lh-inspector-input");
    return input instanceof HTMLInputElement && !input.disabled && input.value === "Root";
  });
  await setReactInput(tabB.getByLabel("Nazwa"), "Writer B");
  const saveB = tabB.getByRole("button", { name: "Zapisz" });
  if (await saveB.isEnabled()) await saveB.click();
  const tabConflict = tabB.getByRole("alert");
  await tabConflict.waitFor({ timeout: 10000 });
  const tabConflictText = await tabConflict.innerText();
  const tabStored = await readProjectJson(tabA, "proj-c103-tabs");
  const tabFile = path.join(work, "tabs.json");
  fs.writeFileSync(tabFile, tabStored);
  const tabHash = semanticHash(tabFile);

  await browser.close();
  await new Promise((resolve) => server.close(resolve));

  const devPort = await freePort();
  let devLog = "";
  const dev = spawn(path.join(REPO, "apps/web/node_modules/.bin/vite"), ["--host", "127.0.0.1", "--port", String(devPort), "--strictPort", "--bypass-lock"], {
    cwd: path.join(REPO, "apps/web"),
    stdio: ["ignore", "pipe", "pipe"],
  });
  process.on("exit", () => {
    if (dev.exitCode === null) dev.kill("SIGTERM");
  });
  dev.stdout.on("data", (chunk) => {
    devLog += chunk.toString();
  });
  dev.stderr.on("data", (chunk) => {
    devLog += chunk.toString();
  });
  const devUrl = `http://127.0.0.1:${devPort}`;
  const devDeadline = Date.now() + 30000;
  let devReady = false;
  while (Date.now() < devDeadline) {
    if (dev.exitCode !== null) break;
    try {
      const response = await fetch(devUrl);
      if (response.ok) {
        devReady = true;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!devReady) {
    throw new Error(`Vite dev server did not start on ${devUrl}\n${devLog}`);
  }

  const coreUrl = `/@fs${path.join(REPO, "packages/core/src/index.ts")}`;
  const commandBrowser = await playwright.chromium.launch(launchOptions);
  const commandPage = await commandBrowser.newPage();
  await commandPage.goto(devUrl, { waitUntil: "domcontentloaded" });
  const commandResult = await commandPage.evaluate(async ({ coreUrl, fixtureText }) => {
    const core = await import(coreUrl);
    const document = core.fromJson(fixtureText);
    const initialWire = core.toJson(document);
    const store = new core.DocumentStore({ document, defaultActor: core.createOwnerActor("local-owner") });
    const rename = {
      expected_revision: 1,
      operations: [{ kind: "UpdateNode", id: { value: "root-c103" }, patch: { name: "Canonical Hero" } }],
    };
    const applied = store.applyBatch(rename);
    const good = applied.ok ? core.semanticSnapshotJson(store.getDocument()) : null;
    const malformed = store.applyBatch({
      expected_revision: applied.ok ? applied.value.revision : 1,
      operations: [{ kind: "DeleteNode", id: { value: "does-not-exist" } }],
    });
    const afterMalformed = core.semanticSnapshotJson(store.getDocument());
    const stale = store.applyBatch({ ...rename, expected_revision: 1 });
    const afterStale = core.semanticSnapshotJson(store.getDocument());
    const undone = store.undo();
    const afterUndo = core.semanticSnapshotJson(store.getDocument());
    const redone = store.redo();
    const afterRedo = core.semanticSnapshotJson(store.getDocument());
    return {
      initialWire,
      appliedOk: applied.ok,
      appliedRevision: applied.ok ? applied.value.revision : applied.error.code,
      good,
      malformedOk: malformed.ok,
      malformedCode: malformed.ok ? null : malformed.error.code,
      afterMalformed,
      staleOk: stale.ok,
      staleCode: stale.ok ? null : stale.error.code,
      afterStale,
      undoneOk: undone.ok,
      undoneRevision: undone.ok ? undone.value.revision : undone.error.code,
      afterUndo,
      redoneOk: redone.ok,
      redoneRevision: redone.ok ? redone.value.revision : redone.error.code,
      afterRedo,
    };
  }, { coreUrl, fixtureText: documentJson });
  const tsWire = path.join(work, "ts-wire.json");
  fs.writeFileSync(tsWire, commandResult.initialWire);
  const rustFixture = semanticHash(FIXTURE);
  const tsParsedByRust = semanticHash(tsWire);
  const tsComparison = {
    match: tsParsedByRust.sha256 === rustFixture.sha256,
    tsViaRustSha256: tsParsedByRust.sha256,
    rustSha256: rustFixture.sha256,
  };
  if (!tsComparison.match) {
    throw new Error(`TS wire reparsed by Rust does not match the fixture snapshot: ${JSON.stringify(tsComparison)}`);
  }

  const storagePage = await commandBrowser.newPage();
  await storagePage.goto(devUrl, { waitUntil: "domcontentloaded" });
  const injectedStorage = await storagePage.evaluate(async () => {
    const storage = await import("/src/storage/index.ts");
    const createdRepo = storage.createCheckpointRepository({
      dbName: "layouthero-c103-injected",
      tabId: "injected-create",
    });
    const created = await createdRepo.createProject({
      projectId: "proj-injected",
      documentId: "doc-injected",
      title: "Injected",
    });
    await createdRepo.close();
    if (!created.ok) return { ok: false, stage: "create", error: created.error.code };
    const repo = storage.createCheckpointRepository({
      dbName: "layouthero-c103-injected",
      tabId: "injected-tab",
      onBeforeCommit: ({ transaction }) => {
        transaction.abort();
      },
    });
    const opened = await repo.open("proj-injected");
    if (!opened.ok) return { ok: false, stage: "open", error: opened.error.code };
    const before = opened.value.documentRevision;
    const mutated = structuredClone(opened.value.document);
    mutated.manifest.title = "Should not commit";
    mutated.manifest.revision = opened.value.document.manifest.revision + 1;
    const saved = await repo.commit({
      projectId: "proj-injected",
      expectedRevision: opened.value.revision,
      document: mutated,
    });
    await repo.close();
    const reader = storage.createCheckpointRepository({
      dbName: "layouthero-c103-injected",
      tabId: "injected-read",
    });
    const reopened = await reader.open("proj-injected");
    await reader.close();
    return {
      ok: true,
      processAlive: true,
      termination: "injected_abort",
      saveOk: saved.ok,
      saveCode: saved.ok ? null : saved.error.code,
      beforeRevision: before,
      afterRevision: reopened.ok ? reopened.value.documentRevision : null,
      title: reopened.ok ? reopened.value.title : null,
    };
  });

  const profile = path.join(work, "chromium-profile");
  const killBrowser = await playwright.chromium.launchPersistentContext(profile, launchOptions);
  const killPage = await killBrowser.newPage();
  await killPage.goto(devUrl, { waitUntil: "domcontentloaded" });
  const killStarted = killPage.evaluate(async () => {
    const storage = await import("/src/storage/index.ts");
    const createdRepo = storage.createCheckpointRepository({
      dbName: "layouthero-c103-kill",
      tabId: "kill-create",
    });
    const created = await createdRepo.createProject({
      projectId: "proj-kill",
      documentId: "doc-kill",
      title: "Durable",
    });
    await createdRepo.close();
    if (!created.ok) return { created: false, error: created.error.code };
    const repo = storage.createCheckpointRepository({
      dbName: "layouthero-c103-kill",
      tabId: "kill-write",
      onBeforeCommit: () => {
        const started = Date.now();
        while (Date.now() - started < 8000) {
          // Hold the IndexedDB transaction open so SIGKILL lands before commit.
        }
      },
    });
    const opened = await repo.open("proj-kill");
    if (!opened.ok) return { created: false, error: opened.error.code };
    const mutated = structuredClone(opened.value.document);
    mutated.manifest.title = "Killed mid-write";
    mutated.manifest.revision = opened.value.document.manifest.revision + 1;
    const saved = await repo.commit({
      projectId: "proj-kill",
      expectedRevision: opened.value.revision,
      document: mutated,
    });
    return { created: true, saveOk: saved.ok, code: saved.ok ? null : saved.error.code };
  }).catch((error) => ({ closedBySignal: true, message: String(error) }));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const killPids = fs.readdirSync("/proc").filter((name) => /^\d+$/.test(name)).filter((pid) => {
    try {
      return fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(profile);
    } catch {
      return false;
    }
  });
  if (killPids.length === 0) throw new Error("Chromium process id was unavailable");
  for (const killPid of killPids) {
    try {
      process.kill(Number(killPid), "SIGKILL");
    } catch {
      // The process may already have exited with its parent.
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  const reloaded = await playwright.chromium.launchPersistentContext(profile, launchOptions);
  const reloadedPage = await reloaded.newPage();
  await reloadedPage.goto(devUrl, { waitUntil: "domcontentloaded" });
  const afterKill = await reloadedPage.evaluate(async () => {
    const storage = await import("/src/storage/index.ts");
    const repo = storage.createCheckpointRepository({
      dbName: "layouthero-c103-kill",
      tabId: "reopen-tab",
    });
    const opened = await repo.open("proj-kill");
    if (!opened.ok) return { ok: false, error: opened.error.code };
    return { ok: true, title: opened.value.title, revision: opened.value.documentRevision };
  });
  await reloaded.close();
  const killOutcome = await killStarted;
  dev.kill("SIGTERM");

  const uiMatchesCli = afterUi.sha256 === afterCli.sha256;
  const report = {
    hashMethod: {
      canonical: "UTF-16 key sort, semantic array order, no insignificant whitespace; integer fields stay integers and float fields keep their float spelling",
      semanticExclusions: ["manifest.created_at", "manifest.updated_at"],
      digest: "SHA-256 over UTF-8 semantic snapshot JSON",
      source: "docs/native-engine/DOCUMENT-COMMANDS.md",
    },
    surfaces: {
      cli: CLI,
      browserDist: BROWSER_DIST,
      uiOrigin: baseUrl,
    },
    parity: {
      beforeSha256: before.sha256,
      cliSha256: afterCli.sha256,
      uiSha256: afterUi.sha256,
      match: uiMatchesCli,
      tsRustFixtureMatch: tsComparison.match,
    },
    malformed: {
      cliExitCode: malformed.exitCode,
      cliSignal: malformed.signal,
      invalidExitCode: invalid.exitCode,
      fileUnchanged: malformedBefore.equals(malformedAfter),
      browserCode: commandResult.malformedCode,
      browserSnapshotUnchanged: commandResult.afterMalformed === commandResult.good,
    },
    staleRevision: {
      firstExitCode: staleFirst.exitCode,
      secondExitCode: stale.exitCode,
      secondSignal: stale.signal,
      stderrHasRevisionConflict: stale.stderr.includes("REVISION_CONFLICT"),
      snapshotUnchanged: staleStill.sha256 === staleHash.sha256,
      browserCode: commandResult.staleCode,
      browserSnapshotUnchanged: commandResult.afterStale === commandResult.good,
    },
    undoRedo: {
      cliCrossProcess: {
        exitCode: undo.exitCode,
        signal: undo.signal,
        stderr: undo.stderr.trim(),
        snapshotUnchanged: undoHash.sha256 === afterCli.sha256,
        note: "lh-cli undo starts a new process. History is in memory, so this exit is a normal process result, not a crash.",
      },
      ui: {
        undoneName,
        undoSha256: afterUndo.sha256,
        undoRestoredInitialContent: withoutRevision(afterUndo.json) === withoutRevision(before.json),
        redoSha256: afterRedo.sha256,
        redoRestoredRename: withoutRevision(afterRedo.json) === withoutRevision(afterCli.json),
      },
      browserCommandService: {
        undoneRevision: commandResult.undoneRevision,
        redoneRevision: commandResult.redoneRevision,
        undoSha256: sha256(commandResult.afterUndo),
        redoSha256: sha256(commandResult.afterRedo),
      },
    },
    twoWrites: {
      cli: { winners, conflicts, resultSha256: raceHash.sha256, matchesSingleApply: raceHash.sha256 === afterCli.sha256 },
      ui: {
        alert: tabConflictText,
        storedSha256: tabHash.sha256,
        storedNamesWriterA: tabStored.includes("Writer A") && !tabStored.includes("Writer B"),
      },
    },
    crashRecovery: {
      realProcessTermination: {
        rounds: CRASH_ROUNDS,
        signal: "SIGKILL",
        allPreviousSnapshotRestored: crashRounds.every((item) => item.recoveredMatchesPrevious && item.termination.kind === "signal"),
        byPhase: Object.fromEntries(PHASES.map((phase) => [phase, crashRounds.filter((item) => item.phase === phase).length])),
      },
      injectedAbort: {
        rounds: injectedAborts.length,
        allLiveProcessFailures: injectedAborts.every((item) => item.termination.kind === "exit" && item.termination.injectedAbort && item.recoveredMatchesPrevious),
        phases: injectedAborts,
      },
      browser: {
        injectedAbort: injectedStorage,
        realProcessKill: {
          pids: killPids.map(Number),
          signal: "SIGKILL",
          inFlightResult: killOutcome,
          afterReopen: afterKill,
        },
      },
    },
  };

  if (!uiMatchesCli) {
    fs.writeFileSync(path.join(HERE, "snapshot-hashes.json"), `${JSON.stringify(report.parity, null, 2)}\n`);
    throw new Error(`UI and CLI semantic hashes differ\ncli=${afterCli.json}\nui=${afterUi.json}`);
  }
  if (!report.malformed.fileUnchanged || report.malformed.browserCode !== "NODE_NOT_FOUND") {
    throw new Error(`malformed batch did not roll back: ${JSON.stringify(report.malformed)}`);
  }
  if (!report.staleRevision.snapshotUnchanged || !report.staleRevision.stderrHasRevisionConflict) {
    throw new Error(`stale revision was published: ${JSON.stringify(report.staleRevision)}`);
  }
  if (winners !== 1 || conflicts !== 1) {
    throw new Error(`two CLI writes did not conflict: ${JSON.stringify(report.twoWrites.cli)} ${raceA.stderr} ${raceB.stderr}`);
  }
  if (!report.undoRedo.ui.undoRestoredInitialContent || !report.undoRedo.ui.redoRestoredRename) {
    throw new Error(`UI undo/redo snapshot mismatch: ${JSON.stringify(report.undoRedo.ui)} undoneName=${undoneName}`);
  }
  if (!tabConflictText.includes("Konflikt kart") || !report.twoWrites.ui.storedNamesWriterA) {
    throw new Error(`UI two-tab conflict failed: ${tabConflictText}`);
  }
  if (!injectedStorage.ok || injectedStorage.saveOk || injectedStorage.saveCode !== "TRANSACTION_ABORTED" || injectedStorage.title !== "Injected") {
    throw new Error(`injected browser abort failed: ${JSON.stringify(injectedStorage)}`);
  }
  if (!afterKill.ok || afterKill.title !== "Durable") {
    throw new Error(`browser SIGKILL did not preserve the last commit: ${JSON.stringify(afterKill)}`);
  }

  fs.writeFileSync(path.join(HERE, "snapshot-hashes.json"), `${JSON.stringify({
    hashMethod: report.hashMethod,
    parity: report.parity,
    uiUndoSha256: afterUndo.sha256,
    uiRedoSha256: afterRedo.sha256,
    cliUndoProcess: report.undoRedo.cliCrossProcess,
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(HERE, "recovery-suite.json"), `${JSON.stringify({
    malformed: report.malformed,
    staleRevision: report.staleRevision,
    undoRedo: report.undoRedo,
    twoWrites: report.twoWrites,
    crashRecovery: {
      ...report.crashRecovery,
      rounds: crashRounds,
    },
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(HERE, "summary.json"), `${JSON.stringify(report, null, 2)}\n`);
  await commandBrowser.close();
  console.log(JSON.stringify({ match: uiMatchesCli, cli: afterCli.sha256, ui: afterUi.sha256, crashes: CRASH_ROUNDS }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
