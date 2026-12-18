// Current production-build Chromium proof for V4 M1-07.01.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-07.01/browser-smoke.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1, fresh persistent Chromium
// profile, real IndexedDB, external network requests blocked at the browser
// route layer while the local app origin stays allowed. No account, no API
// key, no profile/AI setup step, no paid services.
//
// This is NOT the RS14 full cold offline origin restart: the local static
// server remains reachable during the main flow. A separate probe at the end
// records the real offline limitation (no service worker/cache; reload after
// the origin disappears fails).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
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
const blankTitle = "Projekt M1-07.01 pusty";
const exampleTitle = "Projekt M1-07.01 przykład";
const exampleKit = "kit-saas";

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

function hashFile(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function builtFiles() {
  const assetsDir = path.join(distDir, "assets");
  const files = [];
  for (const dir of [distDir, assetsDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (!fs.statSync(full).isFile()) continue;
      if (!/\.(js|css|html|wasm|svg)$/.test(name)) continue;
      files.push({
        file: path.relative(distDir, full).replaceAll("\\", "/"),
        bytes: fs.statSync(full).size,
        sha256: hashFile(full),
      });
    }
  }
  return files.sort((a, b) => a.file.localeCompare(b.file));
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
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}

const report = {
  schema: "layouthero-m1-07.01-browser-proof-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  worktreeNote:
    "Evidence ran in the M1-07.01 evidence worktree on top of the recorded commit, before the local scoped evidence commit.",
  runtime: { node: process.version, platform: `${process.platform}/${process.arch}` },
  build: { distDir: "apps/web/dist", files: builtFiles() },
  route: "/projects -> /projects/new -> /p/:projectId/plan -> reload -> /projects -> /p/:projectId/plan; same for example starter",
  routeObserved: [],
  chromium: null,
  chromiumPath: null,
  viewport: { width: 1440, height: 900 },
  account: "none",
  profile: "fresh temporary persistent Chromium profile",
  networkPolicy: {
    mode: "block-external-allow-local-origin",
    localOriginRule: "requests whose URL starts with the local 127.0.0.1 app origin (plus data: and blob:) are allowed; all other requests are aborted with blockedbyclient before they leave the browser",
    note: "This blocks external network services while keeping the local static app origin reachable. It is not a cold offline origin restart (see rs14ColdOfflineCheck).",
  },
  network: {
    originCounts: {},
    externalRequests: [],
    blockedExternalRequests: [],
    consoleErrors: [],
    pageErrors: [],
    failedUrls: [],
  },
  noProfileAiGate: null,
  noCredentials: null,
  blankProject: null,
  exampleProject: null,
  steps: [],
  screenshots: [],
  serverMisses: [],
  rs14ColdOfflineCheck: null,
  limitations: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ok: true, ...detail });
}

function attachPageTracking(page, serverUrl, report, routes) {
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const pathname = new URL(frame.url()).pathname;
    if (routes.at(-1) !== pathname) routes.push(pathname);
  });
  page.on("pageerror", (err) => report.network.pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("data:") || url.startsWith("blob:")) {
      report.network.originCounts["data/blob"] = (report.network.originCounts["data/blob"] ?? 0) + 1;
      return;
    }
    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = "invalid";
    }
    report.network.originCounts[origin] = (report.network.originCounts[origin] ?? 0) + 1;
    if (!url.startsWith(serverUrl)) {
      report.network.externalRequests.push(`${req.method()} ${url}`);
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
          const tx = db.transaction(["projects", "assets"], "readonly");
          let project = null;
          let projectKeys = [];
          let assets = [];
          const keysRequest = tx.objectStore("projects").getAllKeys();
          keysRequest.onsuccess = () => {
            projectKeys = keysRequest.result ?? [];
          };
          const projectRequest = tx.objectStore("projects").get(projectId);
          projectRequest.onsuccess = () => {
            project = projectRequest.result ?? null;
          };
          const assetsRequest = tx.objectStore("assets").getAll();
          assetsRequest.onsuccess = () => {
            assets = assetsRequest.result ?? [];
          };
          tx.oncomplete = () => {
            db.close();
            const documentJson = project ? JSON.parse(project.documentJson) : null;
            resolve({
              version,
              stores,
              projectKeys,
              project: project
                ? {
                    projectId: project.projectId,
                    documentId: project.documentId,
                    title: project.title,
                    storageRevision: project.storageRevision,
                    documentRevision: project.documentRevision,
                    revision: documentJson?.manifest?.revision ?? null,
                    documentTitle: documentJson?.manifest?.title ?? null,
                    nodeCount:
                      documentJson?.manifest?.pages?.reduce(
                        (sum, page) => sum + (page.nodes?.length ?? 0),
                        0,
                      ) ?? 0,
                    assetRefs: (documentJson?.manifest?.pages ?? [])
                      .flatMap((page) => page.nodes ?? [])
                      .map((node) => node.asset_ref)
                      .filter((value) => typeof value === "string" && value.length > 0),
                  }
                : null,
              assetCount: assets.filter((asset) => asset.projectId === projectId).length,
              assetKeys: assets
                .filter((asset) => asset.projectId === projectId)
                .map((asset) => asset.assetKey)
                .sort(),
            });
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

async function readLocalStorage(page) {
  return page.evaluate(() => {
    const result = {};
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      result[key] = window.localStorage.getItem(key);
    }
    return result;
  });
}

async function visibleGateScan(page) {
  return page.evaluate(() => {
    const text = document.body.innerText;
    const headings = Array.from(document.querySelectorAll("h1, h2, h3")).map((node) =>
      node.textContent?.trim(),
    );
    const passwordInputs = document.querySelectorAll('input[type="password"]').length;
    const apiKeyInputs = Array.from(document.querySelectorAll("input, textarea, select")).filter(
      (element) =>
        /api.?key|token|secret|hasło|password/i.test(
          `${element.getAttribute("name") ?? ""} ${element.getAttribute("id") ?? ""} ${element.getAttribute("aria-label") ?? ""} ${element.getAttribute("placeholder") ?? ""}`,
        ),
    ).length;
    const profileOrAiWords = /(zaloguj|login|sign in|utwórz konto|create account|profil|profile|klucz api|api key|skonfiguruj ai|configure ai)/i;
    const matchingLines = text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && profileOrAiWords.test(line));
    return {
      headings,
      passwordInputs,
      apiKeyInputs,
      matchingLines,
      hasProfileOrAiBlockingStep:
        passwordInputs > 0 ||
        apiKeyInputs > 0 ||
        /^profil$/i.test(headings[0] ?? "") ||
        /^utwórz profil$/i.test(headings[0] ?? ""),
    };
  });
}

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
  const appUrl = server.url;
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-m1-07-01-"));
  context = await chromium.launchPersistentContext(profile, {
    executablePath: chromePath,
    headless: true,
    viewport: report.viewport,
  });
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.startsWith(appUrl) || url.startsWith("data:") || url.startsWith("blob:")) {
      await route.continue();
      return;
    }
    report.network.blockedExternalRequests.push(`${req.method()} ${url}`);
    await route.abort("blockedbyclient");
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachPageTracking(page, server.url, report, routes);
  report.chromium = context.browser()?.version() ?? null;
  recordStep("chromium-launch", {
    version: report.chromium,
    profile: "fresh persistent profile",
    localOrigin: server.url,
    externalRequestsBlockedAtRoute: true,
  });

  async function shot(file) {
    await page.evaluate(() => window.scrollTo(0, 0));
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

  async function createProjectFlow({ starter, title }) {
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    if (starter === "blank") {
      assert.equal(await page.getByTestId("starter-option-blank").getAttribute("aria-checked"), "true");
    } else {
      await page.getByTestId(`starter-option-${starter}`).click();
      await poll(
        async () => (await page.getByTestId(`starter-option-${starter}`).getAttribute("aria-checked")) === "true",
        `starter option ${starter} was not selected`,
      );
    }
    const newProjectGate = await visibleGateScan(page);
    await page.getByLabel("Nazwa projektu").fill(title);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
    await poll(
      async () => (await readStoredState(page, projectId)).project !== null,
      `project ${title} was not persisted`,
    );
    const stored = await readStoredState(page, projectId);
    assert.equal(stored.project.title, title);
    assert.equal(stored.project.documentTitle, title);
    assert.equal(stored.project.storageRevision, 1);
    assert.equal(stored.project.documentRevision, 1);
    if (starter !== "blank") {
      assert.ok(stored.assetCount >= 1, "example project should store at least one referenced asset");
      assert.ok(stored.project.assetRefs.length >= 1, "example document should reference an asset");
    }
    const planGate = await visibleGateScan(page);
    assert.equal(newProjectGate.hasProfileOrAiBlockingStep, false, "new-project screen must not require profile/AI");
    assert.equal(planGate.hasProfileOrAiBlockingStep, false, "plan screen must not require profile/AI");
    return { projectId, stored, newProjectGate, planGate };
  }

  // 1. Normal front door /projects on a fresh profile.
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
  await page.getByText("Nie masz jeszcze lokalnych projektów.").waitFor();
  await page.getByRole("heading", { name: "Ostatnie projekty", exact: true }).waitFor();
  await page.getByRole("link", { name: "Utwórz projekt" }).waitFor();
  const landingGate = await visibleGateScan(page);
  assert.equal(landingGate.hasProfileOrAiBlockingStep, false, "projects screen must not require profile/AI");
  assert.equal(await page.locator("body").getByText(/zaloguj|utwórz konto|api key|klucz api/i).count(), 0);
  const landingShot = await shot("01-projects-fresh.png");
  recordStep("fresh-profile-projects-front-door", {
    expected: "normal /projects route on a fresh profile shows empty local projects and no profile/AI/credential gate",
    headings: landingGate.headings,
    passwordInputs: landingGate.passwordInputs,
    apiKeyInputs: landingGate.apiKeyInputs,
    screenshot: landingShot,
  });

  // 2. Blank project: /projects -> Utwórz projekt -> name -> create -> Plan.
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
  await page.getByTestId("starter-option-blank").waitFor();
  const newProjectShot = await shot("02-new-project-blank.png");
  const blank = await createProjectFlow({ starter: "blank", title: blankTitle });
  assert.match(new URL(page.url()).pathname, new RegExp(`^/p/${blank.projectId}/plan$`));
  assert.equal(await page.locator(".lh-header-project").textContent().then((text) => text?.includes(blankTitle)), true);
  const blankPlanShot = await shot("03-blank-project-plan.png");
  report.blankProject = {
    projectId: blank.projectId,
    title: blankTitle,
    storedAtCreation: blank.stored,
    gateScan: {
      newProject: blank.newProjectGate,
      plan: blank.planGate,
    },
    screenshots: [newProjectShot, blankPlanShot],
  };
  recordStep("create-blank-project-without-profile-or-ai", {
    expected: "from /projects/new the blank option + name creates a real IndexedDB project with storage/document revision 1 and opens /p/:id/plan without profile or AI setup",
    projectId: blank.projectId,
    stored: blank.stored,
    passwordInputs: blank.newProjectGate.passwordInputs,
    apiKeyInputs: blank.newProjectGate.apiKeyInputs,
    screenshots: [newProjectShot, blankPlanShot],
  });

  // 3. Reload the project route, then return to recent projects and reopen.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await poll(
    async () =>
      (await page.locator(".lh-header-project").textContent().then((text) => text ?? "")).includes(
        blankTitle,
      ),
    "blank project title missing after reload",
  );
  const blankAfterReload = await readStoredState(page, blank.projectId);
  assert.equal(blankAfterReload.project.title, blankTitle);
  await backToProjects();
  const blankCard = page.locator(
    `article[data-testid="project-card"][data-project-id="${blank.projectId}"]`,
  );
  await blankCard.waitFor();
  assert.equal(await blankCard.getByTestId("project-title").textContent(), blankTitle);
  const blankRecentShot = await shot("04-projects-recent-blank-reloaded.png");
  await blankCard.getByTestId("open-project-link").click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, `/p/${blank.projectId}/plan`);
  const blankReopenedShot = await shot("05-blank-reopened.png");
  recordStep("blank-project-survives-reload-and-opens-from-recent", {
    expected: "after page reload the project route still shows the blank project; /projects lists it under Ostatnie projekty and Otwórz projekt reopens it",
    projectId: blank.projectId,
    storedAfterReload: blankAfterReload,
    recentCardTitle: blankTitle,
    reopenedPath: new URL(page.url()).pathname,
    screenshots: [blankRecentShot, blankReopenedShot],
  });

  // 4. Example (starter kit) project through the same normal front door.
  await backToProjects();
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
  await page.getByTestId(`starter-option-${exampleKit}`).click();
  await page.getByTestId(`starter-option-${exampleKit}`).waitFor();
  await poll(
    async () => (await page.getByTestId(`starter-option-${exampleKit}`).getAttribute("aria-checked")) === "true",
    "example starter option was not selected",
  );
  const examplePickerShot = await shot("06-new-project-example-selected.png");
  const example = await createProjectFlow({ starter: exampleKit, title: exampleTitle });
  assert.match(new URL(page.url()).pathname, new RegExp(`^/p/${example.projectId}/plan$`));
  const examplePlanShot = await shot("07-example-project-plan.png");
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await poll(
    async () =>
      (await page.locator(".lh-header-project").textContent().then((text) => text ?? "")).includes(
        exampleTitle,
      ),
    "example project title missing after reload",
  );
  const exampleAfterReload = await readStoredState(page, example.projectId);
  assert.equal(exampleAfterReload.project.title, exampleTitle);
  assert.equal(exampleAfterReload.project.storageRevision, 1);
  assert.equal(exampleAfterReload.assetCount, example.stored.assetCount);
  await backToProjects();
  await poll(
    async () => (await page.getByTestId("project-card").count()) === 2,
    "both projects should appear under recent projects",
  );
  const exampleCard = page.locator(
    `article[data-testid="project-card"][data-project-id="${example.projectId}"]`,
  );
  await exampleCard.waitFor();
  assert.equal(await exampleCard.getByTestId("project-title").textContent(), exampleTitle);
  const bothRecentShot = await shot("08-projects-recent-both.png");
  await exampleCard.getByTestId("open-project-link").click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, `/p/${example.projectId}/plan`);
  const exampleReopenedShot = await shot("09-example-reopened.png");
  report.exampleProject = {
    projectId: example.projectId,
    title: exampleTitle,
    starterKit: exampleKit,
    storedAtCreation: example.stored,
    storedAfterReload: exampleAfterReload,
    gateScan: {
      newProject: example.newProjectGate,
      plan: example.planGate,
    },
    screenshots: [examplePickerShot, examplePlanShot, bothRecentShot, exampleReopenedShot],
  };
  recordStep("create-example-project-and-open-from-recent-without-profile-or-ai", {
    expected: "from /projects/new an example starter kit + name creates a local IndexedDB project with referenced assets, survives reload, appears in recent projects, and reopens without profile or AI setup",
    projectId: example.projectId,
    starterKit: exampleKit,
    stored: exampleAfterReload,
    passwordInputs: example.newProjectGate.passwordInputs,
    apiKeyInputs: example.newProjectGate.apiKeyInputs,
    screenshots: [examplePickerShot, examplePlanShot, bothRecentShot, exampleReopenedShot],
  });

  // 5. No credentials/services check: storage and DOM scan.
  const localStorage = await readLocalStorage(page);
  const secretKeyPattern = /api.?key|secret|token|password|hasło|credential|auth/i;
  const suspiciousStorageKeys = Object.keys(localStorage).filter((key) => secretKeyPattern.test(key));
  assert.deepEqual(suspiciousStorageKeys, [], "no credential-like localStorage keys expected");
  const exampleState = await readStoredState(page, example.projectId);
  assert.deepEqual(
    [...exampleState.stores].sort(),
    ["assets", "checkpoints", "history", "journal", "projects", "trash"],
  );
  const finalGate = await visibleGateScan(page);
  assert.equal(finalGate.passwordInputs, 0);
  assert.equal(finalGate.apiKeyInputs, 0);
  const serviceWorkers = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supported: false, registrations: [] };
    const regs = await navigator.serviceWorker.getRegistrations();
    return { supported: true, registrations: regs.map((reg) => reg.scope) };
  });
  report.noProfileAiGate = {
    checkedRoutes: ["/projects", "/projects/new", "/p/:projectId/plan"],
    passwordInputs: 0,
    apiKeyInputs: 0,
    blockingProfileOrAiStep: false,
  };
  report.noCredentials = {
    localStorageKeys: Object.keys(localStorage).sort(),
    suspiciousStorageKeys,
    indexedDbStores: [...exampleState.stores].sort(),
    passwordInputs: finalGate.passwordInputs,
    apiKeyInputs: finalGate.apiKeyInputs,
    serviceWorkerRegistrations: serviceWorkers.registrations,
  };
  recordStep("no-network-services-or-credentials", {
    expected:
      "all observed requests stay on the local app origin, no external request is attempted, no credential fields or credential-like localStorage keys exist, and no service worker is registered",
    originCounts: report.network.originCounts,
    externalRequests: report.network.externalRequests,
    blockedExternalRequests: report.network.blockedExternalRequests,
    localStorageKeys: Object.keys(localStorage).sort(),
    indexedDbStores: [...exampleState.stores].sort(),
    serviceWorkerRegistrations: serviceWorkers.registrations,
  });

  // Assertions for the main local-origin flow.
  assert.deepEqual(report.network.externalRequests, [], "no external requests expected");
  assert.deepEqual(report.network.blockedExternalRequests, [], "no external request should even be attempted");
  assert.deepEqual(report.network.consoleErrors, []);
  assert.deepEqual(report.network.pageErrors, []);
  assert.deepEqual(report.network.failedUrls, []);
  assert.deepEqual(server.misses, []);
  assert.equal(serviceWorkers.registrations.length, 0, "no service worker is expected in the current build");
  assert.deepEqual(routes, [
    "/projects",
    "/projects/new",
    `/p/${blank.projectId}/plan`,
    "/projects",
    `/p/${blank.projectId}/plan`,
    "/projects",
    "/projects/new",
    `/p/${example.projectId}/plan`,
    "/projects",
    `/p/${example.projectId}/plan`,
  ]);

  // 6. Separate RS14 probe: stop the local origin and reload. Because the
  // current production build has no service worker/offline cache, a cold
  // offline origin restart cannot load the app. Record this real limitation
  // without counting it as a failure of the M1-07.01 external-blocked flow.
  await server.close();
  server = null;
  let coldReloadError = null;
  try {
    await page.reload({ waitUntil: "networkidle", timeout: 15_000 });
  } catch (error) {
    coldReloadError = String(error?.message ?? error).split("\n")[0];
  }
  const offlineProbeText = await page
    .locator("body")
    .innerText({ timeout: 2_000 })
    .catch(() => "");
  report.rs14ColdOfflineCheck = {
    performed: true,
    method: "closed the local static origin server, then page.reload() in the same Chromium profile",
    serviceWorkersRegistered: 0,
    reloadFailed: coldReloadError !== null,
    reloadError: coldReloadError,
    appShellLoaded: /Projekty|Plan|Nowy projekt/.test(offlineProbeText),
    conclusion:
      "Current production build has no service worker/offline app-shell cache. With the local origin stopped, reload fails; a full cold offline origin restart is therefore not satisfied and remains RS14/M5-01 scope. This is distinct from the verified M1-07.01 flow, where external network requests were blocked while the local app origin stayed reachable.",
  };
  assert.equal(report.rs14ColdOfflineCheck.reloadFailed, true, "expected offline reload to fail without an origin or service worker");
  report.limitations.push(
    "M1-07.01 evidence blocks external network requests but keeps the local 127.0.0.1 static origin reachable; it does not prove RS14 cold offline origin restart.",
    "No service worker or offline cache exists in the current production build, so reload with the origin stopped fails (recorded in rs14ColdOfflineCheck).",
    "Automated browser evidence is not K11 human cohort data and does not close M1-12 or C1-01.",
  );

  report.ok = true;
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    `PASS M1-07.01 Chromium ${report.chromium}: /projects -> new blank + example -> name -> no profile/AI -> reload -> recent open; 0 external requests; RS14 cold offline limitation recorded`,
  );
} catch (error) {
  report.error = String(error?.stack ?? error);
  report.finishedAt = new Date().toISOString();
  try {
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  } catch {
    // Best effort report write.
  }
  console.error(error);
  process.exitCode = 1;
} finally {
  await context?.close().catch(() => {});
  if (server) await server.close();
  if (profile) fs.rmSync(profile, { recursive: true, force: true });
}
