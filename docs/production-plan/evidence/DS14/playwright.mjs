// DS14 browser evidence: component matrix gallery with size/mode/long-label
// examples, keyboard insertion for every supported combination, and explained
// disallowed combinations. Run after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/DS14/playwright.mjs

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
const reportPath = path.join(here, "ds14-report.json");
const galleryPath = path.join(here, "ds14-gallery.json");
const screenshotsDir = path.join(here, "screenshots");
const LONG_LABEL = "Potwierdź i wyślij formularz do zespołu";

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
  throw new Error("playwright package not found. Set PLAYWRIGHT_PATH or run pnpm install.");
}

function findChrome() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) {
    return process.env.CHROMIUM_PATH;
  }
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
  const misses = [];
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const isStaticAsset = pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm";
    const filePath = isStaticAsset
      ? path.resolve(distDir, "." + pathname)
      : path.resolve(distDir, "index.html");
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

async function readDatabase(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("layouthero-checkpoints");
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["projects"], "readonly");
    const getAll = (store) =>
      new Promise((resolve, reject) => {
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const projects = await getAll("projects");
    db.close();
    return projects.map((project) => ({
      projectId: project.projectId,
      documentId: project.documentId,
      title: project.title,
      storageRevision: project.storageRevision,
      documentRevision: project.documentRevision,
      document: JSON.parse(project.documentJson),
    }));
  });
}

async function waitForInstances(page, projectId, expected, predicate) {
  const deadline = Date.now() + 12000;
  let last = null;
  while (Date.now() < deadline) {
    const projects = await readDatabase(page);
    const project = projects.find((item) => item.projectId === projectId);
    const instances = project.document.manifest.pages
      .flatMap((pageDoc) => pageDoc.nodes)
      .filter((node) => node.kind === "instance");
    last = instances.map((node) => ({
      id: node.id.value,
      name: node.name,
      variant: node.variant ?? {},
      overrides: node.overrides ?? {},
    }));
    if (instances.length === expected && (!predicate || predicate(last))) {
      return { instances: last, project };
    }
    await page.waitForTimeout(100);
  }
  throw new Error(
    `instance condition not met for ${projectId}: expected=${expected} last=${JSON.stringify(last)}`,
  );
}

async function installKeyLog(page) {
  await page.evaluate(() => {
    window.__ds14Keys = [];
    if (window.__ds14KeysInstalled) return;
    window.__ds14KeysInstalled = true;
    document.addEventListener(
      "keydown",
      (event) => {
        const target = event.target;
        window.__ds14Keys.push({
          key: event.key,
          code: event.code,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          targetTag: target?.tagName ?? null,
          targetAriaLabel: target?.getAttribute?.("aria-label") ?? null,
          targetText: typeof target?.textContent === "string" ? target.textContent.trim().slice(0, 80) : null,
        });
      },
      true,
    );
  });
}

async function readKeyLog(page) {
  return page.evaluate(() => (window.__ds14Keys ?? []).map((entry) => ({ ...entry })));
}

const report = {
  schema: "layouthero-ds14-component-matrix-gallery-v1",
  task: "DS14",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  offline: { externalRequestsBlocked: [], externalRequestsSeen: [] },
  projectId: null,
  component: null,
  supportedGallery: [],
  keyboardResults: [],
  negative: null,
  keyLog: [],
  network: { consoleErrors: [], pageErrors: [], failedUrls: [] },
  error: null,
};

let context;
let server;
let userDataDir;

try {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);
  fs.mkdirSync(screenshotsDir, { recursive: true });
  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  server = await startAppServer();
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-ds14-profile-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: findChrome(),
    headless: true,
    viewport: { width: 1440, height: 1000 },
  });
  report.chromium = context.browser()?.version() ?? "chromium";

  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(server.url) || url.startsWith("data:") || url.startsWith("blob:")) {
      await route.continue();
      return;
    }
    report.offline.externalRequestsBlocked.push(`${route.request().method()} ${url}`);
    await route.abort();
  });

  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(6000);
  page.on("pageerror", (err) => report.network.pageErrors.push(`${err.message}\n${err.stack ?? ""}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
  });

  // 1. Create a real starter project and open the Library Components section.
  await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
  await page.getByTestId("starter-option-kit-saas").click();
  await page.locator("#project-name").fill("DS14 Component Matrix");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.waitForURL(/\/p\/[^/]+\/plan$/);
  const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);
  report.projectId = projectId;
  await page.goto(`${server.url}/p/${projectId}/design/overview`, { waitUntil: "networkidle" });
  await page.getByRole("application", { name: "Design canvas" }).waitFor();

  await page.getByRole("tab", { name: "Library", exact: true }).click();
  const library = page.getByTestId("library-panel");
  await library.waitFor();
  await library.getByRole("tab", { name: "Components", exact: true }).click();
  const matrix = page.getByTestId("component-matrix");
  await matrix.waitFor();
  const summary = (await page.getByTestId("component-matrix-summary").innerText()).trim();
  assert.match(summary, /SaaSButton: 2 wspieranych kombinacji/);
  report.component = { id: "comp-saas-btn", name: "SaaSButton", initialSummary: summary };

  const cells = matrix.getByTestId("component-matrix-cell");
  await cells.first().waitFor();
  assert.equal(await cells.count(), 2, "expected two supported tone combinations initially");
  await installKeyLog(page);

  // 2. Capture the gallery and one image per supported combination (light + dark modes).
  for (const mode of ["light", "dark"]) {
    if (mode === "dark") {
      await page.getByRole("button", { name: "Artwork Dark", exact: true }).click();
      await page.waitForTimeout(150);
    }
    const shot = `ds14-gallery-${mode}.png`;
    await page.screenshot({ path: path.join(screenshotsDir, shot), fullPage: true });
    report.supportedGallery.push({
      kind: "gallery-mode",
      mode,
      screenshot: shot,
    });
  }
  await page.getByRole("button", { name: "Artwork Light", exact: true }).click();
  await page.waitForTimeout(150);

  // 3. Keyboard results for every supported combination (Enter standard, Space long label).
  const supportedLabels = await cells.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-combination")),
  );
  for (const combination of supportedLabels) {
    const tone = combination.split("tone=")[1];
    assert.ok(tone, `tone missing in ${combination}`);
    const cell = matrix.locator(`[data-testid="component-matrix-cell"][data-combination="${combination}"]`);
    const cellShot = `ds14-cell-tone-${tone}.png`;
    await cell.screenshot({ path: path.join(screenshotsDir, cellShot) });
    const sizes = await cell.getByTestId("component-matrix-sizes").locator(".lh-component-matrix-size").count();
    const modes = await cell.getByTestId("component-matrix-modes").locator(".lh-component-matrix-mode").count();
    const longText = (await cell.getByTestId("component-matrix-long-label").innerText()).trim();
    assert.equal(sizes, 3, `${combination}: expected S/M/L size examples`);
    assert.equal(modes, 2, `${combination}: expected Light/Dark examples`);
    assert.ok(longText.includes(LONG_LABEL), `${combination}: long label example missing`);
    report.supportedGallery.push({
      kind: "combination",
      combination,
      tone,
      screenshot: cellShot,
      sizes: ["S", "M", "L"],
      modes: ["light", "dark"],
      longLabel: longText,
    });

    // Standard example via keyboard Enter.
    const standardButton = cell.getByTestId("matrix-insert-standard");
    const standardLabel = await standardButton.getAttribute("aria-label");
    await standardButton.focus();
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      standardLabel,
    );
    await page.keyboard.press("Enter");
    const standardState = await waitForInstances(
      page,
      projectId,
      2,
      (instances) => {
        const created = instances.find((item) => item.variant.tone === tone && Object.keys(item.overrides).length === 0);
        return Boolean(created);
      },
    );
    const standardStatus = (await matrix.getByTestId("component-matrix-status").innerText()).trim();
    assert.match(standardStatus, /klawiatura: tak/);
    assert.match(standardStatus, /standard/);
    const standardShot = `ds14-keyboard-${tone}-standard.png`;
    await page.screenshot({ path: path.join(screenshotsDir, standardShot), fullPage: true });
    const standardCreated = standardState.instances.find(
      (item) => item.variant.tone === tone && Object.keys(item.overrides).length === 0,
    );
    await page.keyboard.press("Control+z");
    await waitForInstances(page, projectId, 1);
    report.keyboardResults.push({
      combination,
      tone,
      example: "standard",
      key: "Enter",
      focusedAriaLabel: standardLabel,
      statusText: standardStatus,
      inserted: standardCreated,
      undoRestoredCount: 1,
      screenshot: standardShot,
      status: "passed",
    });

    // Long-label example via keyboard Space.
    const longButton = cell.getByTestId("matrix-insert-long");
    const longAria = await longButton.getAttribute("aria-label");
    await longButton.focus();
    await page.keyboard.press("Space");
    const longState = await waitForInstances(
      page,
      projectId,
      2,
      (instances) =>
        instances.some(
          (item) =>
            item.variant.tone === tone &&
            (item.overrides["text"]?.characters === LONG_LABEL ||
              item.overrides["text.characters"] === LONG_LABEL),
        ),
    );
    const longStatus = (await matrix.getByTestId("component-matrix-status").innerText()).trim();
    assert.match(longStatus, /klawiatura: tak/);
    assert.match(longStatus, /długa etykieta/);
    const longShot = `ds14-keyboard-${tone}-long.png`;
    await page.screenshot({ path: path.join(screenshotsDir, longShot), fullPage: true });
    const longCreated = longState.instances.find(
      (item) =>
        item.variant.tone === tone &&
        (item.overrides["text"]?.characters === LONG_LABEL ||
          item.overrides["text.characters"] === LONG_LABEL),
    );
    await page.keyboard.press("Control+z");
    await waitForInstances(page, projectId, 1);
    report.keyboardResults.push({
      combination,
      tone,
      example: "long-label",
      key: "Space",
      focusedAriaLabel: longAria,
      statusText: longStatus,
      inserted: longCreated,
      undoRestoredCount: 1,
      screenshot: longShot,
      status: "passed",
    });
  }

  // 4. Negative: add the `state` axis without disabled rules, add only default
  // rules, then the disabled combinations must be explained instead of empty.
  const editor = page.getByTestId("component-variants-editor");
  await editor.getByLabel("Nowa oś").fill("state");
  await editor.getByLabel("Wartości (po przecinku)").fill("default, disabled");
  await editor.getByLabel("Domyślna").fill("default");
  await editor.getByRole("button", { name: "Dodaj oś wariantów" }).click();
  await page.waitForFunction(
    () => {
      const summaryText = document.querySelector('[data-testid="component-matrix-summary"]')?.textContent ?? "";
      return summaryText.includes("4 niedozwolonych");
    },
    null,
    { timeout: 8000 },
  );

  for (const tone of ["primary", "secondary"]) {
    const comboSelect = editor.getByLabel("tone", { selector: "select" });
    const stateSelect = editor.getByLabel("state", { selector: "select" });
    await comboSelect.selectOption(tone);
    await stateSelect.selectOption("default");
    await editor.getByLabel("Właściwość").fill("paint");
    await editor
      .getByLabel("Wartość (JSON)")
      .fill(
        JSON.stringify(
          tone === "primary"
            ? { kind: "solid", r: 88, g: 73, b: 213, a: 255 }
            : { kind: "solid", r: 71, g: 85, b: 105, a: 255 },
        ),
      );
    await editor.getByRole("button", { name: "Zapisz regułę wariantu" }).click();
    await page.waitForTimeout(250);
  }
  await page.waitForFunction(
    () => {
      const summaryText = document.querySelector('[data-testid="component-matrix-summary"]')?.textContent ?? "";
      return (
        summaryText.includes("2 wspieranych kombinacji") &&
        summaryText.includes("2 niedozwolonych")
      );
    },
    null,
    { timeout: 8000 },
  );

  const disallowed = matrix.locator('[data-testid="component-matrix-cell"][data-supported="false"]');
  await disallowed.first().waitFor();
  assert.equal(await disallowed.count(), 2);
  const disallowedEntries = [];
  for (let index = 0; index < 2; index += 1) {
    const cell = disallowed.nth(index);
    const combination = await cell.getAttribute("data-combination");
    const text = (await cell.innerText()).trim();
    assert.match(text, /Niedozwolona kombinacja/);
    assert.match(text, /state=disabled/);
    assert.match(text, /is not defined/);
    assert.equal(await cell.getByRole("button").count(), 0, "disallowed combination must not offer insertion");
    disallowedEntries.push({ combination, text, buttons: 0 });
  }
  const negativeScreenshot = "ds14-disallowed.png";
  await page.screenshot({ path: path.join(screenshotsDir, negativeScreenshot), fullPage: true });
  const negativeCellScreenshot = "ds14-disallowed-cell.png";
  await disallowed.first().screenshot({ path: path.join(screenshotsDir, negativeCellScreenshot) });

  const finalSummary = (await page.getByTestId("component-matrix-summary").innerText()).trim();
  report.negative = {
    id: "disallowed-combination-explained",
    status: "passed",
    summary: finalSummary,
    combinations: disallowedEntries,
    screenshots: [negativeScreenshot, negativeCellScreenshot],
  };

  report.keyLog = await readKeyLog(page);
  report.offline.externalRequestsSeen = [...report.offline.externalRequestsBlocked];
  report.ok =
    report.network.consoleErrors.length === 0 &&
    report.network.pageErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    report.offline.externalRequestsBlocked.length === 0 &&
    report.keyboardResults.every((entry) => entry.status === "passed") &&
    report.keyboardResults.length === 4 &&
    report.negative.status === "passed";

  const gallery = {
    schema: "layouthero-ds14-state-gallery-v1",
    task: "DS14",
    generatedAt: report.startedAt,
    component: report.component,
    supported: report.supportedGallery.filter((entry) => entry.kind === "combination"),
    modes: report.supportedGallery.filter((entry) => entry.kind === "gallery-mode"),
    keyboardResults: report.keyboardResults,
    negative: report.negative,
    projectId: report.projectId,
    finalSummary,
  };
  fs.writeFileSync(galleryPath, `${JSON.stringify(gallery, null, 2)}\n`);
} catch (error) {
  report.error = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
  report.ok = false;
} finally {
  report.finishedAt = new Date().toISOString();
  if (context) await context.close().catch(() => {});
  if (server) await server.close().catch(() => {});
  if (userDataDir) fs.rmSync(userDataDir, { recursive: true, force: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        error: report.error,
        component: report.component,
        gallery: report.supportedGallery.map((entry) => entry.screenshot),
        keyboardResults: report.keyboardResults.map((entry) => ({
          combination: entry.combination,
          example: entry.example,
          key: entry.key,
          status: entry.status,
        })),
        negative: report.negative
          ? { status: report.negative.status, summary: report.negative.summary }
          : null,
        report: path.relative(repoDir, reportPath),
        gallery: path.relative(repoDir, galleryPath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
