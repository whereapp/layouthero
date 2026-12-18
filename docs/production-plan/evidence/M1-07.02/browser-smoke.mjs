// Local genuine-Chromium product proof for V4 M1-07.02.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-07.02/browser-smoke.mjs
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
const PREFS_KEY = "layouthero:preferences-v1";
const TUTORIAL_KEY = "layouthero:tutorial-v1";
const USER_SETTING_KEY = "layouthero:unrelated-user-setting";
const projectTitle = "M1-07.02 Preferences and Tutorial";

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
  schema: "layouthero-m1-07.02-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran on the M1-07.02 implementation in the working tree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /settings/preferences -> /p/:projectId/plan",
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
          let projectKeys = [];
          let history = null;
          const projectKeysRequest = tx.objectStore("projects").getAllKeys();
          const projectRequest = tx.objectStore("projects").get(projectId);
          const historyRequest = tx.objectStore("history").get(projectId);
          projectKeysRequest.onsuccess = () => {
            projectKeys = projectKeysRequest.result ?? [];
          };
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          historyRequest.onsuccess = () => {
            history = historyRequest.result ?? null;
          };
          tx.oncomplete = () => {
            db.close();
            resolve({ version, stores, projectKeys, project, history });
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
  return {
    dbVersion: state.version,
    stores: state.stores,
    projectCount: state.projectKeys.length,
    storageRevision: state.project?.storageRevision ?? null,
    documentRevision: documentJson?.manifest.revision ?? null,
    title: state.project?.title ?? null,
    nodeNames: documentJson?.manifest.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
    historyPresent: state.history !== null,
  };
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
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-m1-07-02-"));
  let context = null;
  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath,
      headless: true,
      viewport: report.viewport,
    });
    const page = context.pages()[0] ?? (await context.newPage());
    attachPageTracking(page, server.url, errors, routes);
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

    const tutorialRegion = page.getByRole("region", { name: "Samouczek projektu" });
    const helpDialog = page.getByRole("dialog", { name: "Pomoc i skróty klawiaturowe" });

    // 1. Fresh profile: no preferences exist. The app must persist the working resolved theme.
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.evaluate((key) => localStorage.setItem(key, "keep-me"), USER_SETTING_KEY);
    const initialPrefs = await page.evaluate((key) => localStorage.getItem(key), PREFS_KEY);
    assert.ok(initialPrefs, "working theme preferences must be persisted when missing");
    const parsedInitialPrefs = JSON.parse(initialPrefs);
    assert.equal(parsedInitialPrefs.theme, "light");
    assert.equal(parsedInitialPrefs.density, "comfortable");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    recordStep("working-theme-persisted-when-missing", {
      expected: "fresh profile has no preferences; startup persists resolved working theme and default density",
      storedPreferences: parsedInitialPrefs,
      htmlTheme: "light",
    });

    // 2. Create a blank project offline; the optional tutorial starts at step 1 on the project.
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill(projectTitle);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const projectUrl = page.url();
    const projectId = decodeURIComponent(new URL(projectUrl).pathname.split("/")[2]);
    assert.match(new URL(projectUrl).pathname, /^\/p\/[^/]+\/plan$/);
    await tutorialRegion.waitFor();
    await tutorialRegion.getByText("Krok 1 z 3").waitFor();
    await tutorialRegion.getByRole("heading", { name: "Etapy projektu" }).waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), new RegExp(projectTitle));
    const baselineStored = await readStoredState(page, projectId);
    const baselineSummary = summarizeStoredState(baselineStored);
    assert.equal(baselineSummary.projectCount, 1);
    assert.equal(baselineSummary.storageRevision, 1);
    const tutorialStep1Shot = await shot("01-tutorial-step-1.png");
    recordStep("project-created-and-tutorial-starts-at-step-1", {
      projectId,
      projectUrl,
      tutorialStep: 1,
      revision: 1,
      expected: "blank project opens offline at revision 1; optional tutorial is visible at step 1 of 3",
      stored: baselineSummary,
      screenshot: tutorialStep1Shot,
    });

    // 3. Complete the first step, then interrupt after step 1. Progress is persisted.
    await tutorialRegion.getByRole("button", { name: "Dalej" }).click();
    await tutorialRegion.getByText("Krok 2 z 3").waitFor();
    await tutorialRegion.getByRole("heading", { name: "Pierwszy element" }).waitFor();
    let tutorialStore = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), TUTORIAL_KEY));
    assert.deepEqual(tutorialStore[projectId], { status: "active", step: 1 });
    await tutorialRegion.getByRole("button", { name: "Przerwij" }).click();
    await tutorialRegion.waitFor({ state: "detached" });
    tutorialStore = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), TUTORIAL_KEY));
    assert.deepEqual(tutorialStore[projectId], { status: "paused", step: 1 });
    recordStep("tutorial-interrupted-after-step-1", {
      expected: "after advancing to step 2 of 3 and clicking Przerwij, tutorial hides and stores paused step 2",
      storedRecord: tutorialStore[projectId],
    });

    // 4. Work preferences: theme toggle, density, preserving user settings and unrelated keys.
    await page.getByRole("button", { name: "Toggle theme" }).click();
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
    assert.ok(await page.evaluate(() => document.body.classList.contains("dark")));
    // Simulate a pre-existing user field in the same preferences object; updates must preserve it.
    const withUserField = await page.evaluate((key) => {
      const prefs = JSON.parse(localStorage.getItem(key) ?? "{}");
      prefs.customUserField = "keep-me";
      localStorage.setItem(key, JSON.stringify(prefs));
      return prefs;
    }, PREFS_KEY);
    assert.equal(withUserField.customUserField, "keep-me");
    await page.getByRole("navigation", { name: "Project navigation" }).getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { name: "Preferences", exact: true }).waitFor();
    await page.getByRole("button", { name: "Change density" }).click();
    await page.getByTestId("preferences-status").getByText(/Motyw: dark\. Gęstość: compact\./).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.density), "compact");
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
    const storedPrefsAfterChange = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), PREFS_KEY));
    assert.equal(storedPrefsAfterChange.theme, "dark");
    assert.equal(storedPrefsAfterChange.density, "compact");
    assert.equal(storedPrefsAfterChange.customUserField, "keep-me");
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), USER_SETTING_KEY), "keep-me");
    const preferencesShot = await shot("02-preferences-dark-compact.png");
    recordStep("work-preferences-persist-and-preserve-user-settings", {
      expected: "theme toggle and density change persist to localStorage, apply to chrome, and preserve existing user fields and unrelated keys",
      storedPreferences: storedPrefsAfterChange,
      unrelatedUserSetting: "keep-me",
      density: "compact",
      theme: "dark",
      screenshot: preferencesShot,
    });

    // 5. Return to the same project with a full page reload. Paused tutorial stays hidden; Help resumes it.
    await page.goto(projectUrl, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await tutorialRegion.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.density), "compact");
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), USER_SETTING_KEY), "keep-me");
    assert.match(await page.locator(".lh-header-project").textContent(), new RegExp(projectTitle));
    await page.getByRole("button", { name: "Otwórz pomoc i skróty" }).click();
    await helpDialog.waitFor();
    await helpDialog.getByTestId("help-tutorial-status").getByText("Samouczek wstrzymany na kroku 2 z 3.").waitFor();
    const helpPausedShot = await shot("03-help-resumes-paused-tutorial.png");
    recordStep("reload-keeps-preferences-and-paused-tutorial-hidden", {
      expected: "after reload the same project shows dark/compact chrome, tutorial stays hidden, and Help shows paused step 2 of 3",
      theme: "dark",
      density: "compact",
      helpStatus: "Samouczek wstrzymany na kroku 2 z 3.",
      tutorialVisibleOnReload: false,
      screenshot: helpPausedShot,
    });

    await helpDialog.getByRole("button", { name: "Wznów samouczek" }).click();
    await tutorialRegion.waitFor();
    await tutorialRegion.getByText("Krok 2 z 3").waitFor();
    await tutorialRegion.getByRole("heading", { name: "Pierwszy element" }).waitFor();
    assert.equal(new URL(page.url()).pathname, new URL(projectUrl).pathname);
    const projectIdAfterResume = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
    assert.equal(projectIdAfterResume, projectId);
    assert.match(await page.locator(".lh-header-project").textContent(), new RegExp(projectTitle));
    const resumedStored = await readStoredState(page, projectId);
    assert.deepEqual(resumedStored.project, baselineStored.project, "tutorial/preferences must not mutate stored document");
    assert.equal(summarizeStoredState(resumedStored).projectCount, 1);
    const resumedShot = await shot("04-resumed-step-2-same-project.png");
    recordStep("tutorial-resumed-from-help-on-same-project-after-reload", {
      expected:
        "Help resumes at saved step 2 of 3 on the same projectId/route without creating a project or mutating the stored document",
      projectId,
      sameProjectId: true,
      sameRoute: true,
      projectCount: 1,
      revision: 1,
      tutorialStep: 2,
      storedDocumentUnchanged: true,
      stored: summarizeStoredState(resumedStored),
      screenshot: resumedShot,
    });

    // 6. Complete tutorial, restart it from Help, then skip it (optional flow).
    await tutorialRegion.getByRole("button", { name: "Dalej" }).click();
    await tutorialRegion.getByText("Krok 3 z 3").waitFor();
    await tutorialRegion.getByRole("button", { name: "Zakończ" }).click();
    await tutorialRegion.waitFor({ state: "detached" });
    tutorialStore = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), TUTORIAL_KEY));
    assert.deepEqual(tutorialStore[projectId], { status: "completed", step: 2 });
    await page.getByRole("button", { name: "Otwórz pomoc i skróty" }).click();
    await helpDialog.waitFor();
    await helpDialog.getByTestId("help-tutorial-status").getByText(/Samouczek ukończony/).waitFor();
    const completedShot = await shot("05-help-completed-tutorial.png");
    await helpDialog.getByRole("button", { name: "Uruchom samouczek ponownie" }).click();
    await tutorialRegion.getByText("Krok 1 z 3").waitFor();
    await tutorialRegion.getByRole("button", { name: "Pomiń samouczek" }).click();
    await tutorialRegion.waitFor({ state: "detached" });
    tutorialStore = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), TUTORIAL_KEY));
    assert.deepEqual(tutorialStore[projectId], { status: "skipped", step: 0 });
    const finalStored = await readStoredState(page, projectId);
    assert.deepEqual(finalStored.project, baselineStored.project, "full tutorial flow must not mutate stored document");
    recordStep("tutorial-completes-restarts-and-skips-optionally", {
      expected: "completing hides tutorial and Help offers restart from step 1; skipping hides it without document mutation",
      completedRecord: { status: "completed", step: 2 },
      skippedRecord: tutorialStore[projectId],
      storedDocumentUnchanged: true,
      screenshot: completedShot,
    });

    // 7. Local storage guard in real Chromium: blocked localStorage must not crash the app or block the project.
    await page.addInitScript(() => {
      const fail = () => {
        throw new DOMException("storage blocked", "SecurityError");
      };
      Object.defineProperty(Storage.prototype, "getItem", { value: fail, configurable: true });
      Object.defineProperty(Storage.prototype, "setItem", { value: fail, configurable: true });
      Object.defineProperty(Storage.prototype, "removeItem", { value: fail, configurable: true });
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await tutorialRegion.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.density), "comfortable");
    await page.getByRole("button", { name: "Toggle theme" }).click();
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
    await tutorialRegion.getByRole("button", { name: "Pomiń samouczek" }).click();
    await tutorialRegion.waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), new RegExp(projectTitle));
    const guardedStored = await readStoredState(page, projectId);
    assert.deepEqual(guardedStored.project, baselineStored.project, "blocked localStorage must not block or mutate the project");
    const guardShot = await shot("06-storage-blocked-guard.png");
    recordStep("blocked-local-storage-guard-keeps-app-and-project-working", {
      expected:
        "when Storage methods throw, the project still loads from IndexedDB, preferences fall back safely, theme toggle works in memory, and tutorial actions do not crash (progress cannot persist without storage)",
      fallbackTheme: "light",
      fallbackDensity: "comfortable",
      projectLoaded: true,
      storedDocumentUnchanged: true,
      screenshot: guardShot,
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
