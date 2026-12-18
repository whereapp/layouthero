import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "chromium-smoke-report.json");
const filteredScreenshotPath = path.join(here, "chromium-layer-filter.png");
const reopenedScreenshotPath = path.join(here, "chromium-layer-reopened.png");
const projectTitle = "M1-09.01 Layers";

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const local = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(local)) return local;
  const root = path.join(os.homedir(), ".npm/_npx");
  if (fs.existsSync(root)) {
    for (const entry of fs.readdirSync(root)) {
      const candidate = path.join(root, entry, "node_modules/playwright/index.js");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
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
  ok: false,
  route: "/projects -> /projects/new -> /p/:projectId/design/:pageId",
  chromium: null,
  wasmBytes: 0,
  projectTitle,
  fixture: "Mobile Companion Flow starter kit (synthetic local fixture)",
  steps: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

async function readTreeRows(page) {
  return page.getByRole("tree", { name: "Layers" }).evaluate((tree) =>
    Array.from(tree.querySelectorAll('[role="treeitem"]')).map((item) => ({
      id: item.getAttribute("data-node-id"),
      label: item.getAttribute("aria-label"),
      context: item.getAttribute("data-filter-context") === "true",
      disabled: item.getAttribute("aria-disabled") === "true",
      selected: item.getAttribute("aria-selected") === "true",
    })),
  );
}

async function waitForRowOrder(page, expectedIds) {
  await page.waitForFunction(
    (ids) => {
      const tree = document.querySelector('[role="tree"][aria-label="Layers"]');
      if (!tree) return false;
      const actual = Array.from(tree.querySelectorAll('[role="treeitem"]')).map((item) =>
        item.getAttribute("data-node-id"),
      );
      return JSON.stringify(actual) === JSON.stringify(ids);
    },
    expectedIds,
    { timeout: 10000 },
  );
  return readTreeRows(page);
}

const originalNames = [
  "Mobile Screen",
  "Welcome Card",
  "Device Illustration",
  "Welcome Title",
  "Feature Highlights",
  "Feature Item",
  "Get Started CTA",
];
const reorderedNames = [
  "Mobile Screen",
  "Welcome Card",
  "Welcome Title",
  "Device Illustration",
  "Feature Highlights",
  "Feature Item",
  "Get Started CTA",
];
const labelName = (row) => row.label.split(",")[0];

async function run() {
  const distWasm = path.join(distDir, "lh_adapter.wasm");
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html (run build first)`);
  assert.ok(fs.existsSync(distWasm), `missing ${distWasm}`);
  report.wasmBytes = fs.statSync(distWasm).size;

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  let browser;
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    report.chromium = browser.version();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const consoleErrors = [];
    const pageErrors = [];
    const failedUrls = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) failedUrls.push(`${res.status()} ${res.url()}`);
    });

    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByRole("radio", { name: /Mobile Companion Flow/ }).click();
    await page.getByLabel("Nazwa projektu").fill(projectTitle);
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const planUrl = page.url();
    const projectId = /\/p\/([^/]+)\//.exec(planUrl)?.[1] ?? null;
    report.projectId = projectId;
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByRole("tree", { name: "Layers" }).waitFor();
    const initialRows = await readTreeRows(page);
    assert.deepEqual(initialRows.map(labelName), originalNames);
    const idForName = Object.fromEntries(initialRows.map((row) => [labelName(row), row.id]));
    const originalOrder = originalNames.map((name) => idForName[name]);
    const reorderedOrder = reorderedNames.map((name) => idForName[name]);
    recordStep("open-design-route", { ok: true, pathname: new URL(page.url()).pathname, order: initialRows.map(labelName) });

    const filter = page.getByLabel("Filtruj warstwy", { exact: true });
    await filter.click();
    await filter.fill("Title");
    assert.equal(await filter.evaluate((element) => element === document.activeElement), true);
    const filteredRows = await readTreeRows(page);
    assert.deepEqual(
      filteredRows.map(labelName),
      ["Mobile Screen", "Welcome Card", "Welcome Title"],
    );
    assert.equal(filteredRows[0].context, true);
    assert.equal(filteredRows[1].context, true);
    assert.equal(filteredRows[2].context, false);
    assert.equal(
      await page.getByRole("treeitem", { name: /Device Illustration/ }).count(),
      0,
    );
    assert.equal(await page.getByText("Pokazano 3 z 7 warstw").count(), 1);
    recordStep("filter-active-page-with-ancestry", {
      ok: true,
      query: "Title",
      rows: filteredRows.map(labelName),
      contextRows: filteredRows.filter((row) => row.context).map(labelName),
      filterFocused: true,
    });

    const tree = page.getByRole("tree", { name: "Layers" });
    await tree.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    const titleRow = page.getByRole("treeitem", { name: /Welcome Title/ });
    const titleRowId = await titleRow.getAttribute("id");
    assert.equal(await tree.getAttribute("aria-activedescendant"), titleRowId);
    assert.equal(await tree.evaluate((element) => element === document.activeElement), true);

    await page.keyboard.press("Alt+ArrowUp");
    await page.getByText("Moved Welcome Title backward.").waitFor();
    assert.equal(await tree.evaluate((element) => element === document.activeElement), true);
    assert.equal(await tree.getAttribute("aria-activedescendant"), titleRowId);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.screenshot({ path: filteredScreenshotPath, fullPage: true });
    recordStep("keyboard-reorder-while-filtered", {
      ok: true,
      key: "Alt+ArrowUp",
      rowsVisible: (await readTreeRows(page)).map(labelName),
      activeDescendant: await tree.getAttribute("aria-activedescendant"),
      focused: true,
      status: "Moved Welcome Title backward.",
    });

    await page.getByRole("button", { name: "Wyczyść filtr" }).click();
    assert.equal(await filter.inputValue(), "");
    assert.equal(await filter.evaluate((element) => element === document.activeElement), true);
    const orderAfterClear = (await waitForRowOrder(page, reorderedOrder)).map(labelName);
    assert.equal(await page.getByText("Warstwy: 7").count(), 1);
    recordStep("clear-filter-preserves-canonical-order-and-hidden-sibling", {
      ok: true,
      order: orderAfterClear,
      cardChildren: orderAfterClear.slice(2, 4),
      preservedSibling: "Device Illustration",
      countLabel: "Warstwy: 7",
    });

    await tree.focus();
    await page.keyboard.press("Control+z");
    const orderAfterUndo = (await waitForRowOrder(page, originalOrder)).map(labelName);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await tree.focus();
    await page.keyboard.press("Control+Shift+z");
    const orderAfterRedo = (await waitForRowOrder(page, reorderedOrder)).map(labelName);
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    recordStep("undo-redo-reorder", {
      ok: true,
      orderAfterUndo,
      orderAfterRedo,
    });

    const welcomeCardRow = page.getByRole("treeitem", { name: /Welcome Card/ });
    await welcomeCardRow.click();
    const lockedCheckbox = page.getByRole("checkbox", { name: "Zablokowana" });
    assert.equal(await lockedCheckbox.isChecked(), false);
    await lockedCheckbox.check();
    await page.getByRole("treeitem", { name: /Welcome Card, frame, locked/ }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();

    await filter.fill("Title");
    const lockedRows = await readTreeRows(page);
    assert.deepEqual(
      lockedRows.map(labelName),
      ["Mobile Screen", "Welcome Card", "Welcome Title"],
    );
    assert.equal(lockedRows[2].disabled, true);
    await tree.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await tree.getAttribute("aria-activedescendant"),
      await page.getByRole("treeitem", { name: /Welcome Title/ }).getAttribute("id"),
    );
    await page.keyboard.press("Alt+ArrowDown");
    await page.getByText("Welcome Title is under a locked ancestor.").waitFor();
    assert.equal(await tree.evaluate((element) => element === document.activeElement), true);

    await page.getByRole("button", { name: "Wyczyść filtr" }).click();
    const orderAfterLockedAttempt = (await readTreeRows(page)).map(labelName);
    assert.deepEqual(orderAfterLockedAttempt, reorderedNames);
    recordStep("blocked-reorder-under-locked-parent", {
      ok: true,
      key: "Alt+ArrowDown",
      lockedParent: "Welcome Card",
      rowDisabled: true,
      status: "Welcome Title is under a locked ancestor.",
      order: orderAfterLockedAttempt,
      focused: true,
    });

    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: projectTitle }).waitFor();
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByRole("tree", { name: "Layers" }).waitFor();
    const reopenedRows = await waitForRowOrder(page, reorderedOrder);
    assert.equal(
      reopenedRows.find((row) => labelName(row) === "Welcome Card")?.label,
      "Welcome Card, frame, locked",
    );
    await page.getByRole("treeitem", { name: /Mobile Screen, frame/ }).click();
    assert.equal(await page.getByLabel("Nazwa", { exact: true }).inputValue(), "Mobile Screen");
    await page.screenshot({ path: reopenedScreenshotPath, fullPage: true });
    recordStep("save-reopen-order-and-lock", {
      ok: true,
      pathname: new URL(page.url()).pathname,
      order: reopenedRows.map(labelName),
      lockedParent: "Welcome Card",
      lockedFlagVisible: true,
    });

    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);

    report.ok = true;
    recordStep("screenshots", {
      ok: true,
      files: [
        path.relative(repoDir, filteredScreenshotPath),
        path.relative(repoDir, reopenedScreenshotPath),
      ],
    });
  } finally {
    await browser?.close();
    await server.close();
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }
}

run().catch((error) => {
  report.ok = false;
  report.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.error(report.error);
  process.exit(1);
});
