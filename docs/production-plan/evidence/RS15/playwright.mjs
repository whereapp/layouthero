import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs15-report.json");

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found. Run pnpm install at workspace root.");
}

function buildCopy(tag, targetDir) {
  const result = spawnSync("pnpm", ["--filter", "web", "run", "build"], {
    cwd: repoDir,
    env: { ...process.env, ...(tag ? { LH_BUILD_TAG: tag } : {}) },
    encoding: "utf8",
    timeout: 180000,
  });
  if (result.status !== 0) {
    throw new Error(`build ${tag ?? "A"} failed: ${result.stderr || result.stdout}`);
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.cpSync(distDir, targetDir, { recursive: true });
  const sw = fs.readFileSync(path.join(targetDir, "sw.js"), "utf8");
  const version = /const VERSION = "([^"]+)"/.exec(sw)?.[1] ?? null;
  const html = fs.readFileSync(path.join(targetDir, "index.html"), "utf8");
  const meta = /<meta name="lh-app-version" content="([^"]+)"/.exec(html)?.[1] ?? null;
  return { tag: tag ?? "A", dir: targetDir, version, metaVersion: meta };
}

function listDistFiles(dir, base = dir, out = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) listDistFiles(full, base, out);
    else out.push(`/${path.relative(base, full).split(path.sep).join("/")}`);
  }
  return out;
}

function startAppServer(initialBuild) {
  const mime = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".html": "text/html; charset=utf-8",
    ".wasm": "application/wasm",
    ".json": "application/json; charset=utf-8",
  };
  const state = {
    build: initialBuild,
    blocked: new Set(),
    blockedHits: [],
    misses: [],
    version: "A",
  };
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const build = state.build;
    if (state.blocked.has(pathname)) {
      state.blockedHits.push(pathname);
      res.writeHead(404).end("blocked for RS15 incomplete update");
      return;
    }
    const isStaticAsset =
      pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm" || pathname === "/sw.js";
    const filePath = isStaticAsset
      ? path.resolve(build.dir, "." + pathname)
      : path.resolve(build.dir, "index.html");
    if (filePath !== build.dir && !filePath.startsWith(`${build.dir}${path.sep}`)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      state.misses.push(pathname);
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
        state,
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
  task: "RS15 / M5-01 cache update A -> B with two open tabs and incomplete update",
  browser: null,
  builds: [],
  steps: [],
  limitations: [
    "Evidence builds A, B and C are produced from the same source; LH_BUILD_TAG appends a marker comment to built JS after Vite hashing so the test proves cache-version isolation even when asset file names are identical.",
    "WebKit and Firefox are out of scope here (RS17 browser matrix).",
  ],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function attachErrors(page, errors) {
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
  attachErrors(page, errors);
  return { context, page };
}

async function waitForAppOffline(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const deadline = Date.now() + 10000;
    while (!navigator.serviceWorker.controller && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    while (Date.now() < deadline) {
      const names = await caches.keys();
      if (names.some((name) => name.startsWith("layouthero-shell-"))) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

async function readVersion(page) {
  return page.locator('meta[name="lh-app-version"]').getAttribute("content");
}

async function cacheState(page) {
  return page.evaluate(async () => {
    const names = (await caches.keys()).sort();
    const result = {};
    for (const name of names) {
      const cache = await caches.open(name);
      result[name] = (await cache.keys()).map((request) => new URL(request.url).pathname).sort();
    }
    return result;
  });
}

async function workerVersion(page, selector) {
  return page.evaluate(async (which) => {
    const reg = await navigator.serviceWorker.getRegistration();
    const worker = which === "waiting" ? reg?.waiting : reg?.active;
    if (!worker) return null;
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => resolve(null), 1500);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(event.data?.version ?? null);
      };
      worker.postMessage({ type: "GET_VERSION" }, [channel.port2]);
    });
  }, selector);
}

async function triggerUpdateAndWaitWaiting(page) {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.update();
  });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const waiting = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      return Boolean(reg?.waiting);
    });
    if (waiting) return true;
    await sleep(100);
  }
  return false;
}

async function fetchText(page, url) {
  return page.evaluate(async (target) => {
    const response = await fetch(target);
    return { ok: response.ok, status: response.status, text: await response.text() };
  }, url);
}

async function assetPath(buildDir) {
  const dir = path.join(buildDir, "assets");
  const file = fs.readdirSync(dir).find((name) => name.endsWith(".js"));
  return `/assets/${file}`;
}

async function createProjectWithFrame(page, title) {
  await page.goto(`${page.url().split("/projects")[0]}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Utwórz projekt" }).click();
  await page.getByLabel("Nazwa projektu").fill(title);
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name: "Design", exact: true })
    .click();
  const canvas = page.getByRole("application", { name: "Design canvas" });
  await canvas.waitFor();
  await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
  return { canvas };
}

async function run() {
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const buildsRoot = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs15-builds-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs15-profile-"));
  const buildA = buildCopy("", path.join(buildsRoot, "A"));
  const buildB = buildCopy("B", path.join(buildsRoot, "B"));
  const buildC = buildCopy("C", path.join(buildsRoot, "C"));
  report.builds = [buildA, buildB, buildC].map(({ tag, version, metaVersion }) => ({
    tag,
    version,
    metaVersion,
    jsAsset: path.join(tag === "A" ? buildA.dir : tag === "B" ? buildB.dir : buildC.dir, "assets"),
  }));
  assert.notEqual(buildA.version, buildB.version, "A and B have distinct cache versions");
  assert.notEqual(buildB.version, buildC.version, "B and C have distinct cache versions");
  assert.equal(buildA.metaVersion, buildA.version);
  assert.equal(buildB.metaVersion, buildB.version);

  const server = await startAppServer(buildA);
  const errors = { pageErrors: [], consoleErrors: [], failedUrls: [] };
  let context = null;
  try {
    let launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    report.browser = context.browser()?.version() ?? null;
    const tab1 = launched.page;
    await tab1.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await tab1.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await waitForAppOffline(tab1);
    assert.equal(await readVersion(tab1), buildA.metaVersion);
    const tab2 = await context.newPage();
    attachErrors(tab2, errors);
    await tab2.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await tab2.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    assert.equal(await readVersion(tab2), buildA.metaVersion);
    const cachesA = await cacheState(tab1);
    assert.deepEqual(Object.keys(cachesA), [`layouthero-shell-${buildA.version}`]);
    recordStep("two-tabs-open-on-version-a", {
      ok: true,
      expected: "two open tabs run version A; only cache A exists",
      result: { tab1Version: await readVersion(tab1), tab2Version: await readVersion(tab2), caches: Object.keys(cachesA) },
    });

    // Switch server to build B and let both tabs discover the update.
    server.state.build = buildB;
    const waitingFound = await triggerUpdateAndWaitWaiting(tab1);
    assert.equal(waitingFound, true, "waiting worker B installed");
    const waitingVersion = await workerVersion(tab1, "waiting");
    assert.equal(waitingVersion, buildB.version);
    assert.equal(await workerVersion(tab1, "active"), buildA.version);
    for (const [name, page] of [["tab1", tab1], ["tab2", tab2]]) {
      await page.getByTestId("offline-update").waitFor();
      assert.match(await page.getByTestId("offline-update").textContent(), /Dostępna nowa wersja aplikacji/);
    }
    const jsA = await assetPath(buildA.dir);
    const tab1Before = await fetchText(tab1, jsA);
    const tab2Before = await fetchText(tab2, jsA);
    assert.ok(!tab1Before.text.includes("LH_BUILD_TAG:B"), "tab1 still receives A asset bytes");
    assert.ok(!tab2Before.text.includes("LH_BUILD_TAG:B"), "tab2 still receives A asset bytes");
    const cachesWaiting = await cacheState(tab1);
    assert.deepEqual(
      Object.keys(cachesWaiting).sort(),
      [`layouthero-shell-${buildA.version}`, `layouthero-shell-${buildB.version}`].sort(),
    );
    recordStep("version-b-waits-while-two-tabs-stay-on-a", {
      ok: true,
      expected: "B worker installs into its own cache and waits; both open tabs keep A shell and A asset bytes; update banner is visible",
      result: {
        activeVersion: await workerVersion(tab1, "active"),
        waitingVersion,
        tab1Meta: await readVersion(tab1),
        tab2Meta: await readVersion(tab2),
        tab1FetchedJsHasBuildTagB: tab1Before.text.includes("LH_BUILD_TAG:B"),
        tab2FetchedJsHasBuildTagB: tab2Before.text.includes("LH_BUILD_TAG:B"),
        caches: Object.keys(cachesWaiting).sort(),
        tab1Notice: await tab1.getByTestId("offline-update").textContent(),
        tab2Notice: await tab2.getByTestId("offline-update").textContent(),
      },
    });

    // Unsaved edit defers restart until save; quota fault keeps revision 3 dirty in memory.
    const { canvas } = await createProjectWithFrame(tab2, "RS15 Update");
    await tab2.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      window.__lhOriginalPut = original;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "projects" || this.name === "checkpoints" || this.name === "history" || this.name === "journal") {
          throw new DOMException("Injected quota for RS15 deferral", "QuotaExceededError");
        }
        return original.apply(this, args);
      };
    });
    await tab2.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await tab2.keyboard.press("Enter");
    await tab2.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.match(await tab2.getByText(/^Revision 3$/).textContent(), /Revision 3/);
    await tab2.getByRole("button", { name: "Zaktualizuj teraz", exact: true }).click();
    await tab2.getByText(/Nowa wersja poczeka na zapis zmian/).waitFor();
    assert.equal(await tab2.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)), true);
    assert.equal(await workerVersion(tab2, "active"), buildA.version);
    const tab2DuringDefer = await fetchText(tab2, jsA);
    assert.ok(!tab2DuringDefer.text.includes("LH_BUILD_TAG:B"), "no version mixing while update is deferred");
    recordStep("dirty-editor-defers-restart-until-save", {
      ok: true,
      expected: "with unsaved revision 3 (Tekst 1) the update is deferred; waiting B stays waiting, A remains active, no version mixing",
      result: {
        revision: 3,
        nodeNames: ["Frame 1", "Tekst 1"],
        notice: await tab2.getByTestId("offline-update").textContent(),
        waitingVersion: await workerVersion(tab2, "waiting"),
        activeVersion: await workerVersion(tab2, "active"),
        tab2FetchedJsHasBuildTagB: tab2DuringDefer.text.includes("LH_BUILD_TAG:B"),
      },
    });

    // Clear the quota fault and save; the deferred update activates.
    await tab2.evaluate(() => {
      if (window.__lhOriginalPut) IDBObjectStore.prototype.put = window.__lhOriginalPut;
    });
    await tab2.getByRole("button", { name: "Ponów zapis", exact: true }).click();
    await tab2.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const state = await tab2.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        return { waiting: Boolean(reg?.waiting), activeVersion: null };
      });
      if (!state.waiting) break;
      await sleep(100);
    }
    const activeAfter = await workerVersion(tab2, "active");
    assert.equal(activeAfter, buildB.version);
    // Old tab still runs A in memory and still receives A asset bytes from cache A.
    assert.equal(await readVersion(tab2), buildA.metaVersion);
    await sleep(300);
    const tab2AfterActivation = await fetchText(tab2, jsA);
    assert.ok(!tab2AfterActivation.text.includes("LH_BUILD_TAG:B"), "old tab keeps A bytes after B activates");
    assert.equal(await readVersion(tab1), buildA.metaVersion);
    const tab1AfterActivation = await fetchText(tab1, jsA);
    assert.ok(!tab1AfterActivation.text.includes("LH_BUILD_TAG:B"), "tab1 keeps A bytes after B activates");

    // A newly opened tab gets version B shell and B assets.
    const tab3 = await context.newPage();
    attachErrors(tab3, errors);
    await tab3.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await tab3.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await tab3.evaluate(async () => {
      const deadline = Date.now() + 5000;
      while (!navigator.serviceWorker.controller && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    assert.equal(await readVersion(tab3), buildB.metaVersion);
    const tab3Js = await fetchText(tab3, jsA);
    assert.ok(tab3Js.text.includes("LH_BUILD_TAG:B"), "new tab receives B asset bytes");
    const cachesAfter = await cacheState(tab3);
    assert.ok(cachesAfter[`layouthero-shell-${buildA.version}`], "old cache A retained for old tabs");
    assert.ok(cachesAfter[`layouthero-shell-${buildB.version}`], "cache B exists");
    recordStep("update-activates-after-save-without-mixing", {
      ok: true,
      expected: "after save, waiting worker B activates; old tabs keep A shell and A bytes; freshly opened tab runs B shell and B bytes",
      result: {
        activeWorker: activeAfter,
        oldTab1Meta: await readVersion(tab1),
        oldTab2Meta: await readVersion(tab2),
        oldTab1FetchedJsHasBuildTagB: tab1AfterActivation.text.includes("LH_BUILD_TAG:B"),
        oldTab2FetchedJsHasBuildTagB: tab2AfterActivation.text.includes("LH_BUILD_TAG:B"),
        newTab3Meta: await readVersion(tab3),
        newTab3FetchedJsHasBuildTagB: tab3Js.text.includes("LH_BUILD_TAG:B"),
        caches: Object.keys(cachesAfter).sort(),
      },
    });

    // Negative: incomplete update C (one precache asset returns 404) leaves B serving the app.
    server.state.build = buildC;
    server.state.blocked = new Set(["/lh_adapter.wasm"]);
    const waitingCFound = await triggerUpdateAndWaitWaiting(tab3);
    assert.equal(waitingCFound, false, "incomplete C never becomes waiting");
    const deadlineC = Date.now() + 5000;
    while (server.state.blockedHits.length === 0 && Date.now() < deadlineC) {
      await sleep(100);
    }
    assert.ok(server.state.blockedHits.includes("/lh_adapter.wasm"));
    await sleep(500);
    const cachesAfterFailed = await cacheState(tab3);
    assert.equal(
      cachesAfterFailed[`layouthero-shell-${buildC.version}`],
      undefined,
      "incomplete C cache must be deleted",
    );
    assert.equal(await workerVersion(tab3, "active"), buildB.version);
    const tab4 = await context.newPage();
    attachErrors(tab4, errors);
    await tab4.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await tab4.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    assert.equal(await readVersion(tab4), buildB.metaVersion);
    recordStep("incomplete-update-keeps-runnable-b", {
      ok: true,
      expected: "incomplete C update (WASM 404) fails install, removes its cache, never replaces B; app still opens B",
      result: {
        blockedRequests: server.state.blockedHits,
        activeWorker: await workerVersion(tab4, "active"),
        caches: Object.keys(cachesAfterFailed).sort(),
        newTab4Meta: await readVersion(tab4),
        expectedFailedCache: `layouthero-shell-${buildC.version}`,
      },
    });
    await tab4.close();

    const unexpectedErrors = errors.consoleErrors.filter((line) => !/favicon/i.test(line));
    const failedUrls = errors.failedUrls.filter(
      (line) => !/favicon/i.test(line) && !server.state.blockedHits.some((p) => line.includes(p)),
    );
    assert.deepEqual(errors.pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(failedUrls, []);
    const misses = server.state.misses.filter((item) => item !== "/favicon.ico" && item !== "/favicon.svg");
    assert.deepEqual(misses, []);
    report.ok = true;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(buildsRoot, { recursive: true, force: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    // Restore the default (untagged) build in apps/web/dist.
    spawnSync("pnpm", ["--filter", "web", "run", "build"], {
      cwd: repoDir,
      env: { ...process.env, LH_BUILD_TAG: "" },
      timeout: 180000,
    });
  }
}

run().catch((error) => {
  report.ok = false;
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exit(1);
});
