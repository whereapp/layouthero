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

async function readCanvasInkStats(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".lh-canvas-bitmap");
    if (!(canvas instanceof HTMLCanvasElement)) return { width: 0, height: 0, nonZeroAlpha: 0 };
    const ctx = canvas.getContext("2d");
    if (!ctx || canvas.width === 0 || canvas.height === 0) {
      return { width: canvas.width, height: canvas.height, nonZeroAlpha: 0 };
    }
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonZeroAlpha = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) nonZeroAlpha += 1;
    }
    return { width: canvas.width, height: canvas.height, nonZeroAlpha };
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
    await page.getByLabel("Nazwa projektu").fill("M1-09 Smoke");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();

    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    const canvasView = page.getByRole("application", { name: "Design canvas" });
    await canvasView.waitFor();
    const designUrl = page.url();
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    recordStep("open-design-route", { ok: true, pathname: new URL(designUrl).pathname });

    // 1. Create Ellipse via toolbar + pointer drag in positive world coordinates
    await page.getByRole("button", { name: "Elipsa (O)", exact: true }).click();
    const pointFor = async (worldX, worldY) =>
      page.evaluate(
        ({ worldX, worldY }) => {
          const view = document.querySelector('[aria-label="Design canvas"]');
          if (!(view instanceof HTMLElement)) throw new Error("missing design canvas");
          const rect = view.getBoundingClientRect();
          const [x, y, zoom] = (view.dataset.camera ?? "").split(",").map(Number);
          return {
            x: rect.left + (worldX - x) * zoom,
            y: rect.top + (worldY - y) * zoom,
          };
        },
        { worldX, worldY },
      );
    const p0 = await pointFor(20, 20);
    const p1 = await pointFor(120, 100);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await page.mouse.move(p1.x, p1.y);
    await page.mouse.up();

    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const ellipseStats = await readCanvasInkStats(page);
    assert.ok(ellipseStats.nonZeroAlpha > 0, "expected painted ellipse pixels on canvas bitmap");
    recordStep("create-ellipse", { ok: true, ...ellipseStats });

    // 2. Create Text (initially empty with PINNED_FONT_ID) via toolbar + keyboard Enter
    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvasView.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();

    const nameInput = page.getByLabel("Nazwa", { exact: true });
    const textInput = page.getByLabel("Treść tekstu", { exact: true });
    const sizeInput = page.getByLabel("Rozmiar tekstu", { exact: true });
    assert.equal(await nameInput.inputValue(), "Tekst 1");
    assert.equal(await textInput.inputValue(), "");
    assert.equal(await sizeInput.inputValue(), "16");
    await page.getByText(/inter-regular-4\.0/).waitFor();
    recordStep("create-empty-text", { ok: true, revisionAfterCreate: await page.getByText(/^Revision \d+$/).textContent() });

    // Rename layer separately from text characters
    await nameInput.fill("Nagłówek");
    await page.getByRole("treeitem", { name: /Nagłówek, text/i }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();

    // Verify canvas shortcut isolation while editing text
    await textInput.focus();
    await page.keyboard.type("v");
    assert.equal(
      await page.getByRole("button", { name: "Text (T)", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await textInput.fill("");

    // Real Chromium IME composition via CDP Input.imeSetComposition
    const revBeforeIme = await page.getByText(/^Revision \d+$/).textContent();
    const cdp = await page.context().newCDPSession(page);
    await textInput.focus();
    await cdp.send("Input.imeSetComposition", {
      text: "ni",
      selectionStart: 2,
      selectionEnd: 2,
    });
    assert.equal(await page.getByText(/^Revision \d+$/).textContent(), revBeforeIme);

    await cdp.send("Input.insertText", { text: "Hej M1-09" });
    // Commit explicitly via Enter, then blur — must commit only ONCE
    await page.keyboard.press("Enter");
    await textInput.evaluate((el) => el.blur());
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const revAfterText = await page.getByText(/^Revision \d+$/).textContent();
    const revNumBefore = Number(revBeforeIme.replace("Revision ", ""));
    const revNumAfter = Number(revAfterText.replace("Revision ", ""));
    assert.equal(revNumAfter, revNumBefore + 1, `expected single revision bump, got ${revBeforeIme} -> ${revAfterText}`);
    assert.equal(await nameInput.inputValue(), "Nagłówek");

    // Update font size via UpdateNode.text
    await sizeInput.fill("32");
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    const textStats = await readCanvasInkStats(page);
    assert.ok(textStats.nonZeroAlpha >= ellipseStats.nonZeroAlpha, "expected painted text contours on canvas bitmap");
    recordStep("edit-text-ime-and-size", {
      ok: true,
      revBeforeIme,
      revAfterText,
      ...textStats,
    });

    // 3. Reload and reopen project to verify persistence + real WASM projectShapes re-render
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    await page.getByRole("treeitem", { name: /Nagłówek, text/i }).click();
    assert.equal(await page.getByLabel("Nazwa", { exact: true }).inputValue(), "Nagłówek");
    assert.equal(await page.getByLabel("Treść tekstu", { exact: true }).inputValue(), "Hej M1-09");
    assert.equal(await page.getByLabel("Rozmiar tekstu", { exact: true }).inputValue(), "32");

    // Navigate back to /projects and reopen
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: "M1-09 Smoke" }).waitFor();
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    await page.getByRole("treeitem", { name: /Elipsa 1, ellipse/i }).waitFor();
    await page.getByRole("treeitem", { name: /Nagłówek, text/i }).click();
    assert.equal(await page.getByLabel("Treść tekstu", { exact: true }).inputValue(), "Hej M1-09");
    recordStep("reload-and-reopen", { ok: true });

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
