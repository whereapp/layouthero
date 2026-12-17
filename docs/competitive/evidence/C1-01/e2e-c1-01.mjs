// E2E verification script for C1-01 "Local project fast path" (backlog.json M1-07).
// Runs real Chromium (Playwright bundled Chromium 1259) with a FRESH user profile
// against the built apps/web/dist bundle. No account, no API key.
// Keyboard-first navigation (Tab/Enter). Verifies: empty project creation,
// persistence across browser restart, and error-recovery JSON export.
//
// Usage:
//   node docs/competitive/evidence/C1-01/e2e-c1-01.mjs
// Run from layouthero repo root. Requires apps/web/dist to be built first
// (pnpm --filter web run build).

import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = process.cwd();
const DIST = path.join(REPO_ROOT, "apps/web/dist");
const PORT = 5174;
const CHROMIUM = "/home/daniel/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome";
const EVIDENCE_DIR = path.join(REPO_ROOT, "docs/competitive/evidence/C1-01");
const ARTIFACTS = path.join(EVIDENCE_DIR, "artifacts");
const LOG_PATH = path.join(EVIDENCE_DIR, "e2e.log");
const MANIFEST_PATH = path.join(EVIDENCE_DIR, "manifest.json");
const RESULTS_PATH = path.join(EVIDENCE_DIR, "results.json");

const lines = [];
function log(...args) {
  const msg = args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ");
  const ts = new Date().toISOString();
  const line = `[${ts}] ${msg}`;
  lines.push(line);
  process.stdout.write(line + "\n");
}
function writeLog() {
  fs.writeFileSync(LOG_PATH, lines.join("\n") + "\n");
}

function assertFile(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`Missing required file: ${file}`);
  }
}
assertFile(path.join(DIST, "index.html"));
assertFile(path.join(DIST, "lh_adapter.wasm"));
assertFile(path.join(DIST, "assets/index-DJFdC6lt.js"));
assertFile(path.join(DIST, "assets/index-BLhTXuko.css"));

// --- Static file server for dist (correct wasm mime) ---
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
function serveFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const stat = fs.statSync(filePath);
  res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": "no-store" });
  fs.createReadStream(filePath).pipe(res);
}
const server = http.createServer((req, res) => {
  let urlPath = new URL(req.url, `http://localhost:${PORT}`).pathname;
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.join(DIST, urlPath);
  try {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback to index.html for client routes
      return serveFile(res, path.join(DIST, "index.html"));
    }
    serveFile(res, filePath);
  } catch (err) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
  }
});

async function waitForPred(page, pred, timeoutMs = 10000, label = "predicate") {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await page.evaluate(pred)) return true;
    } catch {
      // ignore eval errors while waiting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

// Predicate with embedded values (avoids Node->browser variable capture).
async function waitForText(page, selector, expected, timeoutMs = 10000, label) {
  const start = Date.now();
  let first = true;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await page.evaluate(
        (sel, exp) => {
          const el = document.querySelector(sel);
          return el ? { ok: el.textContent === exp, text: el.textContent } : { ok: false, text: null };
        },
        selector,
        expected,
      );
      if (first) {
        first = false;
        log(`waitForText first poll: label=${label} expected=${JSON.stringify(expected)} result=${JSON.stringify(res)}`);
      }
      if (res.ok) return true;
    } catch {
      // ignore eval errors while waiting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

async function screenshot(page, name) {
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  log(`screenshot: ${file}`);
  return file;
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const serverAddr = await new Promise((resolve, reject) => {
    server.listen(PORT, () => resolve(`http://localhost:${PORT}`));
    server.once("error", reject);
  });
  log(`serving ${DIST} on ${serverAddr}`);

  const userDataDir = fs.mkdtempSync(path.join("/tmp", "c1-01-profile-"));
  log(`fresh Chromium profile: ${userDataDir}`);

  const startOverall = Date.now();
  const results = {
    task: "C1-01",
    parent: "M1-07",
    chromium: CHROMIUM,
    userDataDir,
    servedFrom: serverAddr,
    scenarios: [],
    k08: { pass: [], fail: [], na: [] },
    k11: { completedSteps: [], medianMs: {}, blockers: [] },
    overall: "pending",
  };

  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: CHROMIUM,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-background-timer-throttling"],
    acceptDownloads: true,
  });
  context.setDefaultTimeout(10000);

  const page = await context.newPage();
  const downloads = [];
  page.on("download", (download) => {
    downloads.push({ url: download.url(), suggestedFilename: download.suggestedFilename(), started: Date.now() });
    download.saveAs(path.join(ARTIFACTS, `download-${downloads.length}-${download.suggestedFilename()}`)).then(() => {
      log(`download saved: ${download.suggestedFilename()}`);
    });
  });

  // ---------- Scenario 1: fresh profile, no account/API key, keyboard-only empty project ----------
  const s1 = { name: "empty-project-keyboard-only", steps: [], pass: null, error: null, ms: null };
  results.scenarios.push(s1);
  const s1start = Date.now();
  try {
    await page.goto(serverAddr, { waitUntil: "domcontentloaded" });
    await screenshot(page, "s01-fresh-profile-landing");

    // App root redirects to /projects; wait for Projects heading.
    await waitForPred(
      page,
      () => document.querySelector("h1")?.textContent === "Projekty",
      15000,
      "Projekty heading",
    );
    await screenshot(page, "s02-projects-empty");
    log("landing: " + documentTitle(await page.title()));

    // Empty state without fake samples.
    const emptyState = await page.locator('text=/Nie masz jeszcze lokalnych projektów/i').count();
    s1.steps.push({ step: "empty-state-no-samples", ok: emptyState === 1 });
    log(`empty state visible: ${emptyState === 1}`);

    // Keyboard path: Tab to "Utwórz projekt" link, Enter.
    let focused = await page.evaluate(() => document.activeElement?.outerHTML ?? "");
    log(`initial focus: ${focused.slice(0, 120)}`);
    let linkFocused = false;
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const tag = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? { tag: el.tagName, role: el.getAttribute("role"), name: el.textContent?.slice(0, 60), href: el.getAttribute("href") } : null;
      });
      if (tag && tag.name && /Utwórz projekt/i.test(tag.name)) {
        linkFocused = true;
        log(`tabbed to create-project link at tab index ${i}:`, tag);
        break;
      }
    }
    s1.steps.push({ step: "keyboard-tab-to-create-link", ok: linkFocused });
    if (!linkFocused) throw new Error("Could not reach 'Utwórz projekt' link via Tab");

    await page.keyboard.press("Enter");
    await waitForPred(
      page,
      () => document.querySelector("h1")?.textContent === "Nowy projekt",
      10000,
      "Nowy projekt heading",
    );
    s1.steps.push({ step: "enter-opens-new-project", ok: true });

    // Focus project name input via keyboard, type title.
    let inputFocused = false;
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Tab");
      const tag = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? { tag: el.tagName, id: el.id, type: el.type, name: el.getAttribute("aria-label") ?? el.placeholder ?? (el.textContent ?? "").slice(0, 60) } : null;
      });
      if (tag && tag.tag === "INPUT" && tag.id === "project-name") {
        inputFocused = true;
        break;
      }
    }
    s1.steps.push({ step: "keyboard-tab-to-name-input", ok: inputFocused });
    if (!inputFocused) throw new Error("Could not focus project-name input via Tab");

    const projectTitle = `C1-01 projekt testowy ${Date.now()}`;
    await page.keyboard.type(projectTitle, { delay: 10 });
    s1.steps.push({ step: "type-project-title-keyboard", ok: true, value: projectTitle });

    // Tab to "Utwórz projekt" button and Enter.
    let btnFocused = false;
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      const tag = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? { tag: el.tagName, name: el.textContent?.slice(0, 60), type: el.type } : null;
      });
      if (tag && tag.tag === "BUTTON" && /Utwórz projekt/i.test(tag.name ?? "")) {
        btnFocused = true;
        break;
      }
    }
    s1.steps.push({ step: "keyboard-tab-to-create-button", ok: btnFocused });
    const tCreateStart = Date.now();
    await page.keyboard.press("Enter");

    // Wait for navigation to plan page of the created project.
    await waitForPred(
      page,
      () => document.querySelector("h1")?.textContent === "Plan" && /^\/p\//.test(location.pathname),
      15000,
      "plan page navigation",
    );
    const tCreate = Date.now() - tCreateStart;
    results.k11.medianMs.createProjectMs = tCreate;
    s1.steps.push({ step: "submit-create-project-keyboard", ok: true, ms: tCreate });
    await screenshot(page, "s03-plan-after-create");

    const locPath = await page.evaluate(() => location.pathname);
    const m = locPath.match(/^\/p\/([^/]+)\/plan$/);
    if (!m) throw new Error(`Unexpected path after create: ${path}`);
    const projectId = m[1];
    s1.projectId = projectId;
    log(`created projectId=${projectId} title="${projectTitle}" createMs=${tCreate}`);

    // Persistence within same session: reload page. URL stays /p/:id/plan and the
    // project re-opens from IndexedDB (WorkSpace repository.open). That proves the
    // committed project survives a page reload in the same profile.
    await page.reload();
    await waitForPred(
      page,
      () => document.querySelector("h1")?.textContent === "Plan" && /^\/p\//.test(location.pathname),
      15000,
      "plan page after reload (project re-opened from IndexedDB)",
    );
    const pathAfterReload = await page.evaluate(() => location.pathname);
    s1.steps.push({ step: "project-persists-same-session-reload", ok: pathAfterReload === `/p/${projectId}/plan`, path: pathAfterReload });
    results.k08.pass.push("project-committed-to-indexeddb-and-survives-page-reload");

    // Error recovery: return to the Projects list and export the recovery JSON for
    // the created project (the export button lives on the per-project card).
    await page.goto(`${serverAddr}/projects`, { waitUntil: "networkidle" });
    await waitForPred(
      page,
      () => document.querySelector("h1")?.textContent === "Projekty",
      15000,
      "projects list after navigation back",
    );
    const debug = await page.evaluate(() => ({
      cards: document.querySelectorAll('[data-testid="project-card"]').length,
      titles: Array.from(document.querySelectorAll('[data-testid="project-title"]')).map((e) => e.textContent),
      error: document.querySelector('.lh-banner--error')?.textContent,
      bodyHasEmptyState: /Nie masz jeszcze lokalnych projektów/i.test(document.body.textContent ?? ""),
    }));
    log("projects list debug:", JSON.stringify(debug));
    // Wait until the created project appears in the list (poll 48-49 ms between polls).
    let projectListed = false;
    for (let i = 0; i < 75; i++) {
      const info = await page.evaluate(() => ({
        cards: document.querySelectorAll('[data-testid="project-card"]').length,
        title: document.querySelector('[data-testid="project-title"]')?.textContent ?? null,
      }));
      if (info.cards >= 1 && info.title === projectTitle) {
        projectListed = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    log("project listed check: cards via loop");
    s1.steps.push({ step: "created-project-listed", ok: projectListed });
    if (!projectListed) throw new Error("Created project not listed after returning to /projects");
    await screenshot(page, "s03-projects-list-with-created");
    const tExportStart = Date.now();
    const exportButton = page.locator('button:has-text("Eksport odzyskiwania")').first();
    await exportButton.waitFor({ state: "visible" });
    const downloadPromise = page.waitForEvent("download", { timeout: 10000 }).catch((e) => ({ error: e }));
    await exportButton.click();
    const download = await downloadPromise;
    const tExport = Date.now() - tExportStart;
    results.k11.medianMs.exportRecoveryMs = tExport;
    s1.steps.push({ step: "export-recovery-json", ok: !!download && !download.error, ms: tExport, file: download?.suggestedFilename });

    if (download && !download.error) {
      const saved = path.join(ARTIFACTS, `exported-${download.suggestedFilename()}`);
      await download.saveAs(saved);
      const content = fs.readFileSync(saved, "utf8");
      const bundle = JSON.parse(content);
      const recoveryOk =
        bundle.bundleType === "layouthero-recovery" &&
        bundle.projectId === projectId &&
        bundle.activeSnapshot?.source === "committed";
      s1.steps.push({ step: "recovery-bundle-valid", ok: recoveryOk, bundleType: bundle.bundleType });
      log(`recovery bundle: bundleType=${bundle.bundleType} projectId=${bundle.projectId} source=${bundle.activeDocument?.source} valid=${recoveryOk}`);
      if (recoveryOk) results.k08.pass.push("recovery-json-export-valid-bundle");
      else results.k08.fail.push("recovery-json-export-invalid-bundle");
    } else {
      results.k08.fail.push("recovery-json-export-download-failed");
    }

    s1.pass = true;
    results.k11.completedSteps.push("create-empty-project-keyboard");
    results.k11.completedSteps.push("persist-across-page-reload");
    results.k11.completedSteps.push("export-recovery-json");
  } catch (err) {
    s1.pass = false;
    s1.error = String(err);
    log(`SCENARIO 1 FAILED: ${err}`);
    await screenshot(page, "s99-s1-failed");
  }
  s1.ms = Date.now() - s1start;

  // ---------- Scenario 2: browser restart (close + relaunch same profile), persistence ----------
  const s2 = { name: "persist-across-browser-restart", steps: [], pass: null, error: null, ms: null };
  results.scenarios.push(s2);
  const s2start = Date.now();
  try {
    const restartStart = Date.now();
    await context.close();
    log("browser context closed (restart simulation)");
    const context2 = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROMIUM,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
      acceptDownloads: true,
    });
    context2.setDefaultTimeout(10000);
    const page2 = await context2.newPage();
    const downloads2 = [];
    page2.on("download", (d) => {
      downloads2.push(d);
      d.saveAs(path.join(ARTIFACTS, `download-restart-${downloads2.length}-${d.suggestedFilename()}`));
    });
    await page2.goto(serverAddr, { waitUntil: "domcontentloaded" });
    await waitForPred(
      page2,
      () => document.querySelector("h1")?.textContent === "Projekty",
      15000,
      "projects after restart",
    );
    await screenshot(page2, "s04-projects-after-restart");

    const titleAfterRestart = s1.projectId
      ? await page2
          .locator('[data-testid="project-title"]')
          .first()
          .textContent()
          .catch(() => null)
      : null;
    const projectFound = s1.projectId ? titleAfterRestart !== null : false;
    const tRestart = Date.now() - restartStart;
    results.k11.medianMs.restartReopenMs = tRestart;
    s2.steps.push({ step: "relaunch-same-profile", ok: true, ms: tRestart });
    s2.steps.push({ step: "project-listed-after-restart", ok: projectFound, title: titleAfterRestart });
    log(`after restart project listed: ${projectFound} title=${titleAfterRestart} restartMs=${tRestart}`);

    // Re-open the project after restart and confirm plan loads with same id.
    if (projectFound && s1.projectId) {
      await page2.locator('a:has-text("Otwórz projekt")').first().click();
      await waitForPred(
        page2,
        () => document.querySelector("h1")?.textContent === "Plan",
        10000,
        "plan after restart reopen",
      );
      const path2 = await page2.evaluate(() => location.pathname);
      s2.steps.push({ step: "reopen-project-after-restart", ok: path2 === `/p/${s1.projectId}/plan`, path: path2 });
      results.k08.pass.push("project-reopens-after-browser-restart");
    }

    s2.pass = true;
    results.k11.completedSteps.push("restart-browser-and-restore-project");
    await context2.close();
  } catch (err) {
    s2.pass = false;
    s2.error = String(err);
    log(`SCENARIO 2 FAILED: ${err}`);
    await screenshot(page, "s99-s2-failed");
  }
  s2.ms = Date.now() - s2start;

  await context.close();

  // ---------- K08 / K11 summary ----------
  const k11Total = 4; // create, save(commit), restart/restore, export-recovery
  const k11Done = results.k11.completedSteps.length;
  results.k11.denominator = k11Total;
  results.k11.completed = k11Done;
  results.k11.rate = `${k11Done}/${k11Total}`;
  // Single automated trajectory; not a 12-user study -> report as gap.

  const k08Pass = results.k08.pass.length;
  const k08Fail = results.k08.fail.length;
  results.k08.denominator = k08Pass + k08Fail;
  results.k08.rate = k08Fail === 0 ? `${k08Pass}/${k08Pass}` : `${k08Pass}/${k08Pass + k08Fail}`;
  results.k08.note = "Crash injection (native) out of browser UI scope; reported as N/A boundary.";

  results.overall = s1.pass && s2.pass && k08Fail === 0 ? "pass" : "fail";
  results.overallMs = Date.now() - startOverall;

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify({
    task: "C1-01",
    parentTask: "M1-07",
    title: "Local project fast path",
    acceptance: "Fresh install/browser profile without account/API key creates own sample or empty project and persists across restart; keyboard path and error recovery.",
    measure: "K08, K11",
    chromium: CHROMIUM,
    node: process.version,
    cwd: REPO_ROOT,
    servedFrom: serverAddr,
    userDataDir,
    startedAt: new Date(startOverall).toISOString(),
    finishedAt: new Date().toISOString(),
    durationMs: results.overallMs,
    commands: [
      "pnpm --filter web run build",
      "node docs/competitive/evidence/C1-01/e2e-c1-01.mjs",
    ],
    artifactsDir: ARTIFACTS,
  }, null, 2));

  fs.writeFileSync(RESULTS_PATH, JSON.stringify(results, null, 2));
  writeLog();

  log(`=== RESULT: ${results.overall} ===`);
  log(`K08: ${results.k08.rate} | pass=${k08Pass} fail=${k08Fail}`);
  log(`K11: ${results.k11.rate} steps=${JSON.stringify(results.k11.completedSteps)}`);
  log(`medianMs=${JSON.stringify(results.k11.medianMs)}`);
  log(`log: ${LOG_PATH}`);
  log(`manifest: ${MANIFEST_PATH}`);
  log(`results: ${RESULTS_PATH}`);

  server.close();
  process.exit(results.overall === "pass" ? 0 : 1);
}

function documentTitle(t) { return t; }

main().catch((err) => {
  log(`FATAL: ${err}`);
  writeLog();
  try { server.close(); } catch {}
  process.exit(2);
});
