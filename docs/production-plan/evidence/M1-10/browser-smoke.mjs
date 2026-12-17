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
const screenshotPath = path.join(here, "chromium-design.png");

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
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
  steps: [],
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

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
    await page.getByLabel("Nazwa projektu").fill("M1-10 Smoke");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    const designUrl = page.url();
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    recordStep("open-design-route", { ok: true, pathname: new URL(designUrl).pathname });

    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    assert.equal(await revision(page), 2);
    recordStep("create-frame", { ok: true, revision: 2 });

    await canvas.focus();
    await page.keyboard.press("Control+Z");
    await page.getByText("Cofnięto. Nowa rewizja 3.").waitFor();
    await page.getByText("No layers on this page.").waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    assert.equal(await revision(page), 3);
    recordStep("undo-new-revision", { ok: true, revision: 3 });

    await canvas.focus();
    await page.keyboard.press("Control+Shift+Z");
    await page.getByText("Ponowiono. Nowa rewizja 4.").waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 4);
    recordStep("redo-new-revision", { ok: true, revision: 4 });

    await page.getByRole("button", { name: "Historia" }).click();
    await page.getByLabel("Nazwa punktu").fill("Z ramką");
    await page.getByRole("button", { name: "Nazwij bieżący punkt" }).click();
    await page.getByText("Nazwano punkt „Z ramką” przy rewizji 4.").waitFor();
    await page.getByRole("button", { name: /Otwarcie dokumentu/ }).click();
    await page.getByText(/Porównanie:/).waitFor();
    await page.getByRole("button", { name: "Przywróć zaznaczony punkt" }).click();
    await page.getByText(/nie jest w dostępnej historii sesji/).waitFor();
    assert.equal(await revision(page), 4);
    await page.getByRole("button", { name: "Zamknij historię" }).click();
    recordStep("unavailable-history-point", { ok: true, revision: 4 });

    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    await page.getByRole("button", { name: "Elipsa (O)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    assert.equal(await revision(page), 6);
    await page.getByRole("button", { name: "Historia" }).click();
    await page.getByRole("button", { name: /Rewizja 5:/ }).waitFor();
    await page.getByRole("button", { name: /Rewizja 6:/ }).waitFor();
    await page.getByRole("button", { name: /Z ramką/ }).click();
    await page.getByRole("button", { name: "Przywróć zaznaczony punkt" }).click();
    await page.getByText("Przywrócono rewizję 4 jako nową rewizję 7.").waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 0);
    assert.equal(await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).count(), 0);
    await page.getByRole("button", { name: /Rewizja 6:/ }).waitFor();
    await page.getByRole("button", { name: "Zamknij historię" }).click();
    recordStep("restore-older-named-point", { ok: true, revision: 7 });

    await canvas.focus();
    await page.keyboard.press("Control+Z");
    await page.getByText("Cofnięto. Nowa rewizja 8.").waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    recordStep("undo-restore", { ok: true, revision: 8 });

    await canvas.focus();
    await page.keyboard.press("Control+K");
    const search = page.getByRole("searchbox", { name: "Szukaj polecenia" });
    await search.waitFor();
    await search.fill("ctrl+z");
    await page.getByRole("option", { name: /Cofnij/ }).waitFor();
    await search.press("Enter");
    await page.getByText("Cofnięto. Nowa rewizja 9.").waitFor();
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).count(), 0);
    assert.equal(await page.getByRole("dialog", { name: "Polecenia" }).count(), 0);
    recordStep("command-search-undo", { ok: true, revision: 9 });

    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).click();
    const textInput = page.getByLabel("Treść tekstu", { exact: true });
    const revBeforeField = await revision(page);
    await textInput.focus();
    await page.keyboard.type("v");
    await page.keyboard.press("Control+Z");
    await page.keyboard.press("Control+K");
    assert.equal(await page.getByRole("button", { name: "Text (T)", exact: true }).getAttribute("aria-pressed"), "true");
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await revision(page), revBeforeField);

    const cdp = await page.context().newCDPSession(page);
    await textInput.focus();
    await cdp.send("Input.imeSetComposition", { text: "ni", selectionStart: 2, selectionEnd: 2 });
    assert.equal(await revision(page), revBeforeField);
    assert.equal(await page.getByRole("dialog").count(), 0);
    recordStep("field-and-ime-isolation", { ok: true, revision: revBeforeField });

    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).count(), 0);
    assert.equal(await revision(page), revBeforeField);
    await page.getByRole("button", { name: "Historia" }).click();
    await page
      .getByText("Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.")
      .waitFor();
    await page.getByRole("button", { name: "Zamknij historię" }).click();
    recordStep("reload-persisted-revision", { ok: true, revision: revBeforeField });

    await page.screenshot({ path: screenshotPath, fullPage: true });
    const misses = server.misses.filter((item) => item !== "/favicon.ico");
    const unexpectedErrors = consoleErrors.filter((line) => !/favicon/i.test(line));
    const unexpectedUrls = failedUrls.filter((line) => !/favicon/i.test(line));
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(unexpectedErrors, []);
    assert.deepEqual(unexpectedUrls, []);
    assert.deepEqual(misses, []);
    report.ok = true;
    recordStep("screenshot", { ok: true, path: path.relative(repoDir, screenshotPath) });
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
