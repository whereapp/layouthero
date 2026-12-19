// C5-04 truthful alpha demo — real UI flows on supported functions.
// Run after `pnpm --filter web run build`:
//   node docs/competitive/evidence/C5-04/demo.mjs
import assert from "node:assert/strict";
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
const reportPath = path.join(here, "demo-report.json");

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
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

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

function layerCountFromText(text) {
  const match = text.match(/Warstwy:\s*(\d+)/);
  return match ? Number(match[1]) : null;
}

function verifyExportArtifacts() {
  const c402 = JSON.parse(fs.readFileSync(path.join(repoDir, "docs/competitive/evidence/C4-02/report.json"), "utf8"));
  const kits = [];
  for (const kit of c402.kits) {
    const kitDir = path.join(repoDir, "docs/competitive/evidence/C4-02", kit.kit);
    const filesOk = kit.files.length >= 3 && kit.files.every((file) => fs.existsSync(path.join(kitDir, file)));
    kits.push({
      kit: kit.kit,
      supported: kit.supported,
      filesOk,
      files: kit.files,
      responsiveCss: kit.responsiveCss,
      reactSyntaxCheck: kit.reactSyntaxCheck,
    });
  }
  assert.equal(kits.length, 3, "expected three starter-kit exports");
  assert.equal(kits.every((kit) => kit.filesOk && kit.supported), true, "kit export files missing");

  const bundleDir = path.join(repoDir, "docs/competitive/evidence/C4-03/bundle");
  const manifest = JSON.parse(fs.readFileSync(path.join(bundleDir, "manifest.json"), "utf8"));
  const hashesOk = manifest.files.every((entry) => {
    const file = path.join(bundleDir, entry.path);
    return fs.existsSync(file) && sha256(fs.readFileSync(file)) === entry.sha256;
  });
  const requiredArtifacts = {
    tokens: fs.existsSync(path.join(bundleDir, "tokens.json")),
    manifest: fs.existsSync(path.join(bundleDir, "manifest.json")),
    issues: fs.existsSync(path.join(bundleDir, "issues.json")),
    archive: fs.existsSync(path.join(bundleDir, "archive.lhproj")),
    source: fs.existsSync(path.join(bundleDir, "source")),
    screenshots: fs.existsSync(path.join(bundleDir, "screenshots")),
  };
  assert.equal(manifest.status, "complete");
  assert.equal(hashesOk, true, "bundle hash mismatch");
  assert.equal(Object.values(requiredArtifacts).every(Boolean), true, "bundle artifact missing");
  assert.equal(manifest.requirementMapping.every((m) => m.status === "mapped"), true);

  const c405 = JSON.parse(
    fs.readFileSync(path.join(repoDir, "docs/competitive/evidence/C4-05/c4-05-gate-report.json"), "utf8"),
  );
  assert.equal(c405.ok, true, "C4-05 automated gate failed");
  return {
    kits,
    cleanFixture: {
      manifestStatus: manifest.status,
      verifiedFiles: manifest.files.length,
      hashesOk,
      requiredArtifacts,
      requirementMapped: true,
    },
    c405: { ok: c405.ok, humanReview: c405.humanReview },
  };
}

const report = {
  gate: "C5-04",
  ok: false,
  generatedAt: new Date().toISOString(),
  mode: "offline Chromium against built apps/web/dist; no account or external network",
  flows: {},
  exportArtifacts: null,
  network: { externalRequestsBlocked: [], pageErrors: [], consoleErrors: [] },
  humanGates: [
    "C5-01 manual keyboard/AT audit and 12 consenting user trials",
    "C5-02 K14 commercial validation with design partners",
    "C4-03 keyboard review and C4-05 human review signatures",
    "Clean install by independent tester and maintainer release approval",
  ],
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

  // 1. Create a local project from a starter kit, then reopen it from the list.
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1, name: "Projekty" }).waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, "demo-01-projects-empty.png") });

  await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
  await page.getByTestId("starter-option-kit-saas").click();
  await page.locator("#project-name").fill("C5-04 Demo Project");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.waitForURL(/\/p\/[^/]+\/plan$/);
  const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  await page.screenshot({ path: path.join(screenshotsDir, "demo-02-project-plan.png") });

  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByTestId("project-card").first().waitFor();
  const projectTitle = (await page.getByTestId("project-title").first().innerText()).trim();
  assert.equal(projectTitle, "C5-04 Demo Project");
  await page.getByTestId("open-project-link").first().click();
  await page.waitForURL(/\/p\/[^/]+\/plan$/);
  report.flows.localProject = {
    starterKit: "kit-saas",
    projectId,
    reopenedFromList: true,
    title: projectTitle,
    passed: true,
  };

  // 2. Design: create a rectangle with keyboard tools, save, reload, verify persistence, undo another edit.
  await page.goto(`${server.url}/p/${projectId}/design/overview`, { waitUntil: "networkidle" });
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor({ timeout: 20000 });
  await page.getByText("Zapisano lokalnie").waitFor();
  const revisionText = async () => {
    const text = await page.locator(".lh-canvas-toolbar span", { hasText: /^Revision / }).first().innerText();
    return Number(text.replace(/\D+/g, ""));
  };
  const layersText = async () => (await page.locator(".lh-layer-filter-count").innerText()).trim();
  const initialLayers = layerCountFromText(await layersText());
  assert.notEqual(initialLayers, null);
  const initialRevision = await revisionText();

  await canvas.focus();
  await page.keyboard.press("r");
  await page.keyboard.press("Enter");
  await page.getByText(/Created rectangle at revision \d+\./).waitFor();
  const afterCreateLayers = layerCountFromText(await layersText());
  const afterCreateRevision = await revisionText();
  assert.equal(afterCreateLayers, initialLayers + 1);
  assert.equal(afterCreateRevision, initialRevision + 1);
  await page.screenshot({ path: path.join(screenshotsDir, "demo-03-design-edit.png") });

  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await page.getByText("Zapisano lokalnie").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await canvas.waitFor({ timeout: 20000 });
  await page.getByText("Zapisano lokalnie").waitFor();
  const reloadedLayers = layerCountFromText(await layersText());
  const reloadedRevision = await revisionText();
  assert.equal(reloadedLayers, initialLayers + 1);
  assert.equal(reloadedRevision, afterCreateRevision);
  const layerLabels = await page.locator('[role="treeitem"]').evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label") ?? ""),
  );
  const hasRect = layerLabels.some((label) => label.startsWith("Prostokąt 1, rect"));
  assert.equal(hasRect, true, "created rectangle not found after reload");

  await canvas.focus();
  await page.keyboard.press("r");
  await page.keyboard.press("Enter");
  await page.getByText(/Created rectangle at revision \d+\./).waitFor();
  const beforeUndoLayers = layerCountFromText(await layersText());
  assert.equal(beforeUndoLayers, initialLayers + 2);
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  await page.waitForFunction(
    (expected) => {
      const el = document.querySelector(".lh-layer-filter-count");
      return el?.textContent?.includes(`Warstwy: ${expected}`);
    },
    initialLayers + 1,
  );
  const afterUndoLayers = layerCountFromText(await layersText());
  assert.equal(afterUndoLayers, initialLayers + 1);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await page.getByText("Zapisano lokalnie").waitFor();
  await page.screenshot({ path: path.join(screenshotsDir, "demo-04-design-undo.png") });
  report.flows.designEditSaveUndo = {
    initialRevision,
    initialLayers,
    afterCreateRevision,
    afterCreateLayers,
    savedAndReloadedRevision: reloadedRevision,
    savedAndReloadedLayers: reloadedLayers,
    createdRectangleLabel: layerLabels.find((label) => label.startsWith("Prostokąt 1, rect")) ?? null,
    afterUndoLayers,
    passed: true,
  };

  // 3. Review: mock-local proposal draft -> reject (document unchanged) -> new draft -> approve -> undo.
  await page.goto(`${server.url}/p/${projectId}/review`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Zaproponuj zmianę" }).click();
  await page.getByTestId("ai-proposal").waitFor();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "draft",
  );
  const draftText = await page.getByTestId("ai-proposal").innerText();
  const baseRevisionMatch = draftText.match(/rewizja bazowa:\s*(\d+)/);
  assert.ok(baseRevisionMatch, "base revision missing from proposal");
  const proposalBaseRevision = Number(baseRevisionMatch[1]);
  const runText = (await page.getByTestId("ai-run").innerText()).trim();
  assert.equal(runText.includes("koszt: nieznany"), true);
  await page.getByRole("button", { name: "Odrzuć" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "rejected",
  );
  const rejectedStatus = (await page.getByTestId("ai-status").innerText()).trim();
  assert.equal(rejectedStatus.includes("Dokument bez zmian"), true);

  await page.getByRole("button", { name: "Zaproponuj zmianę" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "draft",
  );
  await page.getByRole("button", { name: "Zatwierdź" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "applied",
  );
  const approvedStatus = (await page.getByTestId("ai-status").innerText()).trim();
  assert.equal(approvedStatus.includes("Zatwierdzono propozycję"), true);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "superseded",
  );
  const undoneStatus = (await page.getByTestId("ai-status").innerText()).trim();
  assert.equal(undoneStatus.includes("Nowa rewizja"), true);
  await page.getByTestId("ai-proposal").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screenshotsDir, "demo-05-review-proposal.png") });

  await page.goto(`${server.url}/p/${projectId}/design/overview`, { waitUntil: "networkidle" });
  await canvas.waitFor({ timeout: 20000 });
  await page.getByText("Zapisano lokalnie").waitFor();
  const revisionAfterReview = await revisionText();
  assert.equal(revisionAfterReview > proposalBaseRevision, true);
  report.flows.proposalReview = {
    proposalBaseRevision,
    rejectedStatus,
    approvedStatus,
    undoneStatus,
    runText,
    revisionAfterReview,
    passed: true,
  };

  // 4. Export artifacts: three starter-kit exports and one clean delivery bundle.
  report.exportArtifacts = verifyExportArtifacts();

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
