// C6-01 UI evidence — structured brief and Product Map in the real Plan route.
// Run after `pnpm --filter web run build`:
//   node docs/competitive/evidence/C6-01/ui.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const screenshotsDir = path.join(here, "screenshots");
const reportPath = path.join(here, "ui-report.json");

function findPlaywright() {
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found");
}
function findChrome() {
  const root = path.join(os.homedir(), ".cache/ms-playwright");
  const dirs = fs
    .readdirSync(root)
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(a.slice("chromium-".length)) - Number(b.slice("chromium-".length)));
  const latest = dirs.at(-1);
  if (!latest) throw new Error(`no Playwright Chromium under ${root}`);
  return path.join(root, latest, "chrome-linux64/chrome");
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
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const isStaticAsset = pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm";
    const filePath = isStaticAsset
      ? path.resolve(distDir, "." + pathname)
      : path.resolve(distDir, "index.html");
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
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
        close: () => new Promise((done, fail) => server.close((err) => (err ? fail(err) : done()))),
      });
    });
  });
}

const report = {
  gate: "C6-01",
  ok: false,
  generatedAt: new Date().toISOString(),
  mode: "offline Chromium against built apps/web/dist",
  flows: {},
  network: { externalRequestsBlocked: [], pageErrors: [], consoleErrors: [] },
};

fs.mkdirSync(screenshotsDir, { recursive: true });
const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
const { chromium } = playwrightMod.default ?? playwrightMod;
const server = await startAppServer();
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ["--no-sandbox"] });
let exitCode = 1;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(server.url) || url.startsWith("data:") || url.startsWith("blob:")) return route.continue();
    report.network.externalRequestsBlocked.push(`${route.request().method()} ${url}`);
    return route.abort();
  });
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(15000);
  page.on("pageerror", (err) => report.network.pageErrors.push(`${err.message}\n${err.stack ?? ""}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });

  // Create a project so the brief links to real frames from the starter kit.
  await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
  await page.getByTestId("starter-option-kit-saas").click();
  await page.locator("#project-name").fill("C6-01 Brief Project");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.waitForURL(/\/p\/[^/]+\/plan$/);
  const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  await page.getByRole("heading", { level: 1, name: "Plan" }).waitFor();
  await page.getByTestId("requirement-req-1").waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, "ui-01-plan.png"), fullPage: true });

  // Stable ID + rename + acceptance validation.
  const idBefore = (await page.getByTestId("requirement-id-req-1").innerText()).trim();
  assert.equal(idBefore, "req-1");
  const versionBefore = (await page.getByTestId("brief-version").innerText()).trim();
  await page.getByTestId("requirement-title-req-1").fill("Utwórz projekt z listy");
  const idAfter = (await page.getByTestId("requirement-id-req-1").innerText()).trim();
  assert.equal(idAfter, "req-1");
  const versionAfterRename = (await page.getByTestId("brief-version").innerText()).trim();
  assert.notEqual(versionAfterRename, versionBefore);

  await page.getByTestId("requirement-acceptance-req-1").fill("");
  await page.getByTestId("requirement-acceptance-error-req-1").waitFor();
  await page.getByTestId("brief-issue-list").getByText(/EMPTY_ACCEPTANCE/).waitFor();
  const emptyState = {
    inlineError: (await page.getByTestId("requirement-acceptance-error-req-1").innerText()).trim(),
    issueList: (await page.getByTestId("brief-issue-list").innerText()).trim(),
    ok: await page.getByTestId("brief-issues").getAttribute("data-ok"),
  };
  assert.equal(emptyState.ok, "false");
  await page.getByTestId("requirement-acceptance-req-1").fill("Nowy projekt jest widoczny na liście i otwiera się.");
  assert.equal((await page.getByTestId("requirement-acceptance-error-req-1").count()), 0);
  report.flows.requirements = {
    idBefore,
    idAfter,
    versionBefore,
    versionAfterRename,
    emptyState,
    restoredOk: await page.getByTestId("brief-issues").getAttribute("data-ok"),
    passed: true,
  };

  // Decision memory: supersede, history stays, review marker, resolve.
  await page.getByTestId("decision-decision").fill("Eksport tylko po zatwierdzeniu zmiany.");
  await page.getByTestId("decision-rationale").fill("Wymaganie audytu zmian.");
  await page.getByTestId("decision-submit").click();
  assert.equal(await page.getByTestId("decision-dec-1").getAttribute("data-decision-status"), "superseded");
  assert.equal(await page.getByTestId("decision-dec-2").getAttribute("data-decision-status"), "accepted");
  await page.getByTestId("review-needed-req-1").waitFor();
  await page.getByTestId("review-needed-req-2").waitFor();
  await page.getByTestId("resolve-review-req-1").click();
  assert.equal((await page.getByTestId("review-needed-req-1").count()), 0);
  await page.getByTestId("review-needed-req-2").waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, "ui-02-decisions.png"), fullPage: true });
  report.flows.decisions = {
    oldStatus: await page.getByTestId("decision-dec-1").getAttribute("data-decision-status"),
    newStatus: await page.getByTestId("decision-dec-2").getAttribute("data-decision-status"),
    req1Resolved: (await page.getByTestId("review-needed-req-1").count()) === 0,
    req2StillNeedsReview: (await page.getByTestId("review-needed-req-2").count()) === 1,
    passed: true,
  };

  // Missing actual frame: corrupt the link in persistent brief, reload, repair via UI.
  const storageKey = `layouthero.brief.${projectId}`;
  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) throw new Error("brief storage missing");
    const parsed = JSON.parse(raw);
    parsed.screens[0].frameId = "missing-frame-c601";
    window.localStorage.setItem(key, JSON.stringify(parsed));
  }, storageKey);
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("missing-frame-screen-1").waitFor();
  const issueText = (await page.getByTestId("brief-issue-list").innerText()).trim();
  assert.equal(issueText.includes("MISSING_FRAME"), true);
  await page.screenshot({ path: path.join(screenshotsDir, "ui-03-missing-frame.png"), fullPage: true });
  await page.getByTestId("repair-frame-screen-1").click();
  assert.equal((await page.getByTestId("missing-frame-screen-1").count()), 0);
  const repairedFrame = await page.getByTestId("screen-frame-screen-1").inputValue();
  assert.notEqual(repairedFrame, "missing-frame-c601");
  report.flows.frameRepair = {
    issueDetected: issueText.includes("MISSING_FRAME"),
    repairedFrame,
    passed: true,
  };

  // Graph cycle via UI: add self-loop on the default state.
  await page.getByTestId("action-name").fill("Pętla testowa");
  await page.getByTestId("action-add").click();
  await page.getByTestId("brief-issue-list").getByText(/ACTION_CYCLE/).waitFor();
  assert.equal(await page.getByTestId("brief-issues").getAttribute("data-ok"), "false");
  await page.screenshot({ path: path.join(screenshotsDir, "ui-04-cycle.png"), fullPage: true });
  report.flows.cycleCheck = {
    detected: (await page.getByTestId("brief-issue-list").innerText()).includes("ACTION_CYCLE"),
    okAttr: await page.getByTestId("brief-issues").getAttribute("data-ok"),
    passed: true,
  };

  // Persistence after reload.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByTestId("requirement-req-1").waitFor();
  assert.equal(await page.getByTestId("requirement-title-req-1").inputValue(), "Utwórz projekt z listy");
  assert.equal(await page.getByTestId("decision-dec-2").getAttribute("data-decision-status"), "accepted");
  report.flows.persistence = {
    titleAfterReload: await page.getByTestId("requirement-title-req-1").inputValue(),
    versionAfterReload: (await page.getByTestId("brief-version").innerText()).trim(),
    passed: true,
  };

  assert.equal(report.network.externalRequestsBlocked.length, 0);
  assert.equal(report.network.pageErrors.length, 0);
  assert.equal(report.network.consoleErrors.length, 0);
  report.ok = true;
  exitCode = 0;
} catch (error) {
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  report.ok = false;
} finally {
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  await browser.close();
  await server.close();
}
console.log(JSON.stringify({ ok: report.ok, report: path.relative(repoDir, reportPath), error: report.error ?? null }));
process.exit(exitCode);
