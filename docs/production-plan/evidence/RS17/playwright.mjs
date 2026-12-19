import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs17-report.json");
const cacheDir = path.join(os.homedir(), ".cache/ms-playwright");
const firefoxExecutable = path.join(cacheDir, "firefox-1586/firefox/firefox");
const webkitExecutable = path.join(cacheDir, "webkit-2405/pw_run.sh");

const RESTRICTED_WARNING =
  "Zapis do IndexedDB jest ograniczony (np. limit miejsca). Edycja działa w pamięci, ale zapis może się nie udać — pobierz kopię przed edycją.";
const DENIED_MESSAGE =
  "IndexedDB jest zablokowany lub niedostępny w tej przeglądarce. Możesz świadomie pracować w trybie tymczasowym:";
const TEMP_NOTICE = "Tryb tymczasowy: projekty i zmiany istnieją tylko w pamięci tej karty.";

function findPlaywright() {
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found. Run pnpm install at workspace root.");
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
    const isStaticAsset =
      pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm" || pathname === "/sw.js";
    const filePath = isStaticAsset
      ? path.resolve(distDir, "." + pathname)
      : path.resolve(distDir, "index.html");
    if (filePath !== distDir && !filePath.startsWith(`${distDir}${path.sep}`)) {
      res.writeHead(403).end("forbidden");
      return;
    }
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
        close: () =>
          new Promise((done, fail) => {
            server.close((err) => (err ? fail(err) : done()));
          }),
      });
    });
  });
}

function indexedDbFaultScript(errorName) {
  return `(() => {
    const native = indexedDB;
    const fail = () => {
      throw new DOMException("RS17 storage fault", ${JSON.stringify(errorName)});
    };
    const fake = {
      open: fail,
      deleteDatabase: fail,
      cmp: native && native.cmp ? native.cmp.bind(native) : () => 0,
      databases: async () => [],
    };
    Object.defineProperty(window, "indexedDB", { configurable: true, get: () => fake });
  })();`;
}

async function waitForProbe(page) {
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="storage-probe-pending"]'),
    null,
    { timeout: 20000 },
  );
}

async function readStorageUi(page) {
  return page.evaluate(() => {
    const text = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
    return {
      warning: text("storage-warning"),
      unavailable: text("storage-unavailable"),
      temporary: text("temporary-mode-notice"),
      blocked: text("storage-edit-blocked"),
      pending: text("storage-probe-pending"),
      createLocked: Boolean(document.querySelector('[data-testid="create-project-locked"]')),
      titles: [...document.querySelectorAll('[data-testid="project-title"]')].map((node) => node.textContent?.trim() ?? ""),
    };
  });
}

async function createEditedProject(page, title) {
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill(title);
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor({ timeout: 30000 });
  await page.locator(".lh-header-project", { hasText: title }).waitFor({ timeout: 15000 });
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name: "Design", exact: true })
    .click();
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor({ timeout: 30000 });
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor({ timeout: 20000 });
}

const report = {
  ok: false,
  task: "RS17 / M5-04 storage compatibility matrix",
  generatedAt: new Date().toISOString(),
  playwright: null,
  browsers: [],
  webkit: null,
  acceptance: null,
  negative: null,
  error: null,
};

function browserLaunchOptions(kind) {
  if (kind === "firefox") {
    return { executablePath: firefoxExecutable, firefoxUserPrefs: { "dom.indexedDB.enabled": true } };
  }
  return {};
}

async function openContext(browserType, kind, { userDataDir, profile }) {
  const options = {
    headless: true,
    viewport: { width: 1280, height: 800 },
    ...browserLaunchOptions(kind),
  };
  if (profile === "restricted") {
    options.extraHTTPHeaders = undefined;
  }
  const context = await browserType.launchPersistentContext(userDataDir, options);
  if (profile === "restricted") {
    await context.addInitScript({ content: indexedDbFaultScript("QuotaExceededError") });
  }
  return context;
}

async function runNormalProfile(browserType, kind, origin) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `rs17-${kind}-normal-`));
  const cell = {
    browser: kind,
    profile: "normal",
    userDataDir,
    version: null,
    warnedBeforeEdit: null,
    warningText: null,
    created: false,
    reopened: false,
    frameVisibleAfterRestart: false,
    error: null,
  };
  let context;
  try {
    context = await openContext(browserType, kind, { userDataDir, profile: "normal" });
    cell.version = context.browser()?.version() ?? null;
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${origin}/projects`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor({ timeout: 30000 });
    await waitForProbe(page);
    const beforeEdit = await readStorageUi(page);
    cell.warnedBeforeEdit = Boolean(beforeEdit.warning);
    cell.warningText = beforeEdit.warning;
    assert.equal(beforeEdit.temporary, null, "normal profile must not enter temporary mode by itself");
    assert.equal(beforeEdit.createLocked, false, "normal profile must allow creating a project after the probe");
    const title = `RS17 ${kind} normal`;
    await createEditedProject(page, title);
    cell.created = true;
    await context.close();
    context = null;

    context = await openContext(browserType, kind, { userDataDir, profile: "normal" });
    const restarted = context.pages()[0] ?? (await context.newPage());
    await restarted.goto(`${origin}/projects`, { waitUntil: "domcontentloaded" });
    await restarted.getByRole("heading", { name: "Projekty", exact: true }).waitFor({ timeout: 30000 });
    await waitForProbe(restarted);
    await restarted.getByTestId("project-title").filter({ hasText: title }).waitFor({ timeout: 20000 });
    cell.reopened = true;
    await restarted.getByRole("link", { name: "Otwórz projekt" }).click();
    await restarted.getByRole("heading", { name: "Plan", exact: true }).waitFor({ timeout: 30000 });
    await restarted
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await restarted.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor({ timeout: 20000 });
    cell.frameVisibleAfterRestart = true;
    const shot = path.join(here, `rs17-${kind}-normal-reopened.png`);
    await restarted.screenshot({ path: shot });
    cell.screenshot = path.basename(shot);
  } catch (error) {
    cell.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (context) await context.close().catch(() => undefined);
  }
  return cell;
}

async function runRestrictedProfile(browserType, kind, origin) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `rs17-${kind}-restricted-`));
  const cell = {
    browser: kind,
    profile: "restricted",
    restriction: "indexedDB.open throws QuotaExceededError before any edit",
    version: null,
    warnedBeforeEdit: false,
    warningBeforeCreateClick: null,
    temporaryModeAutoEnabled: null,
    createPersisted: null,
    projectAbsentAfterRestart: null,
    error: null,
  };
  let context;
  try {
    context = await openContext(browserType, kind, { userDataDir, profile: "restricted" });
    cell.version = context.browser()?.version() ?? null;
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${origin}/projects`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor({ timeout: 30000 });
    await waitForProbe(page);
    const before = await readStorageUi(page);
    cell.warningBeforeCreateClick = before.warning;
    cell.temporaryModeAutoEnabled = Boolean(before.temporary);
    cell.warnedBeforeEdit = Boolean(before.warning && before.warning.includes("ograniczony"));
    assert.equal(before.temporary, null, "restricted writes must not silently enable temporary mode");
    assert.ok(before.warning && before.warning.includes(RESTRICTED_WARNING.slice(0, 40)), before.warning);
    assert.equal(cell.warnedBeforeEdit, true);

    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill(`RS17 ${kind} restricted`);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByText("Przekroczono limit magazynu lokalnego.").waitFor({ timeout: 15000 });
    assert.equal(page.url().includes("/p/"), false);
    cell.createPersisted = false;
    await context.close();
    context = null;

    context = await openContext(browserType, kind, { userDataDir, profile: "restricted" });
    const restarted = context.pages()[0] ?? (await context.newPage());
    await restarted.goto(`${origin}/projects`, { waitUntil: "domcontentloaded" });
    await waitForProbe(restarted);
    const after = await readStorageUi(restarted);
    cell.projectAbsentAfterRestart = !after.titles.some((title) => title.includes("restricted"));
    cell.warningStillShown = Boolean(after.warning && after.warning.includes("ograniczony"));
    assert.equal(cell.projectAbsentAfterRestart, true);
    const shot = path.join(here, `rs17-${kind}-restricted-warning.png`);
    await restarted.screenshot({ path: shot });
    cell.screenshot = path.basename(shot);
  } catch (error) {
    cell.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (context) await context.close().catch(() => undefined);
  }
  return cell;
}

async function runNegative(browserType, kind, origin) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `rs17-${kind}-denied-`));
  const cell = {
    browser: kind,
    profile: "indexeddb-denied",
    version: null,
    offeredTemporaryMode: false,
    editorBlockedBeforeChoice: false,
    temporaryModeOnlyAfterClick: false,
    projectVisibleInMemory: false,
    projectGoneAfterReload: false,
    error: null,
  };
  let context;
  try {
    context = await browserType.launchPersistentContext(userDataDir, {
      headless: true,
      viewport: { width: 1280, height: 800 },
      ...browserLaunchOptions(kind),
    });
    await context.addInitScript({ content: indexedDbFaultScript("SecurityError") });
    cell.version = context.browser()?.version() ?? null;
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(`${origin}/projects`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor({ timeout: 30000 });
    await waitForProbe(page);
    const before = await readStorageUi(page);
    cell.offeredTemporaryMode = Boolean(before.unavailable && before.unavailable.includes(DENIED_MESSAGE.slice(0, 48)));
    cell.editorBlockedBeforeChoice = before.createLocked === true && before.temporary === null;
    assert.equal(cell.offeredTemporaryMode, true);
    assert.equal(cell.editorBlockedBeforeChoice, true);
    assert.equal(before.temporary, null);

    await page.getByRole("button", { name: "Włącz tryb tymczasowy" }).click();
    await page.waitForLoadState("domcontentloaded");
    await page.getByTestId("temporary-mode-notice").waitFor({ timeout: 20000 });
    const enabled = await readStorageUi(page);
    cell.temporaryModeOnlyAfterClick = Boolean(enabled.temporary && enabled.temporary.includes(TEMP_NOTICE.slice(0, 40)));
    assert.equal(enabled.createLocked, false);
    const title = `RS17 ${kind} temporary`;
    await createEditedProject(page, title);
    cell.projectVisibleInMemory = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("temporary-mode-notice").waitFor({ timeout: 20000 });
    await page.getByText("Projekt nie został znaleziony.").waitFor({ timeout: 20000 });
    cell.projectGoneAfterReload = true;
    const shot = path.join(here, `rs17-${kind}-temporary-mode.png`);
    await page.screenshot({ path: shot });
    cell.screenshot = path.basename(shot);
  } catch (error) {
    cell.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (context) await context.close().catch(() => undefined);
  }
  return cell;
}

async function probeWebKit() {
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { webkit } = playwrightMod.default ?? playwrightMod;
  const cell = {
    browser: "webkit",
    executable: webkitExecutable,
    executableExists: fs.existsSync(webkitExecutable),
    expectedRevision: "2203",
    installedRevision: "2405",
    status: "OPEN",
    version: null,
    error: null,
  };
  if (!cell.executableExists) {
    cell.error = "webkit-2405/pw_run.sh is not installed and Playwright 1.55.0 expects webkit-2203";
    return cell;
  }
  let browser;
  try {
    browser = await webkit.launch({
      headless: true,
      timeout: 15000,
      executablePath: webkitExecutable,
    });
    cell.version = browser.version();
    const outcome = await Promise.race([
      browser.newPage().then(async (page) => {
        await page.setContent("<title>wk</title><p id='t'>ok</p>");
        return { ok: true, text: await page.locator("#t").innerText() };
      }),
      new Promise((resolve) => {
        setTimeout(() => resolve({ ok: false, error: "newPage did not finish within 15s" }), 15000);
      }),
    ]);
    if (!outcome.ok) {
      cell.error = `${outcome.error}. Playwright 1.55.0 talks to WebKit revision 2203; the local build is webkit-2405 (version ${cell.version}).`;
    } else {
      cell.status = "ran";
      cell.error = null;
      cell.text = outcome.text;
    }
  } catch (error) {
    cell.error = error instanceof Error ? error.message.split("\n")[0] : String(error);
  } finally {
    const proc = browser?.process?.();
    if (browser) {
      await Promise.race([
        browser.close().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    if (proc && proc.exitCode === null) {
      proc.kill("SIGKILL");
    }
  }
  return cell;
}

async function main() {
  if (!fs.existsSync(path.join(distDir, "index.html")) || !fs.existsSync(path.join(distDir, "sw.js"))) {
    throw new Error("apps/web/dist is missing. Run pnpm --filter web run build first.");
  }
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const playwright = playwrightMod.default ?? playwrightMod;
  const server = await startAppServer();
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoDir, "node_modules/playwright/package.json"), "utf8"));
    report.playwright = pkg.version;
    const kinds = [
      ["chromium", playwright.chromium],
      ["firefox", playwright.firefox],
    ];
    for (const [kind, browserType] of kinds) {
      const normal = await runNormalProfile(browserType, kind, server.url);
      const restricted = await runRestrictedProfile(browserType, kind, server.url);
      const negative = await runNegative(browserType, kind, server.url);
      report.browsers.push({ kind, normal, restricted, negative });
    }
    report.webkit = await probeWebKit();
    const ran = report.browsers.flatMap((entry) => [entry.normal, entry.restricted, entry.negative]);
    report.acceptance = ran
      .filter((cell) => cell.profile === "normal" || cell.profile === "restricted")
      .every((cell) => (cell.profile === "normal" ? cell.reopened && cell.frameVisibleAfterRestart : cell.warnedBeforeEdit && cell.projectAbsentAfterRestart));
    report.negative = report.browsers.every((entry) => entry.negative.projectGoneAfterReload && entry.negative.editorBlockedBeforeChoice);
    report.ok = report.acceptance === true && report.negative === true && ran.every((cell) => !cell.error);
  } finally {
    await server.close();
  }
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify({ ok: report.ok, browsers: report.browsers.map((entry) => entry.kind), webkit: report.webkit.status }, null, 2));
}

main().catch((error) => {
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exitCode = 1;
});
