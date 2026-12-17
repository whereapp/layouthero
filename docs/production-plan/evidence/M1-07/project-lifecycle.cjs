const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname } = require("node:path");

const dist = resolve("apps/web/dist");
const mime = { ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = (pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm") ? resolve(dist, "." + pathname) : resolve(dist, "index.html");
  if (!file.startsWith(dist + "/")) {
    res.writeHead(404).end();
    return;
  }
  try {
    res.setHeader("Content-Type", mime[extname(file)] ?? "application/octet-stream");
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});

async function run() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(base + "/projects");
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill("Projekt testowy");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const workspacePath = new URL(page.url()).pathname;
    assert.match(workspacePath, /^\/p\/[^/]+\/plan$/);
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt testowy/);
    await page.reload();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt testowy/);
    await page.getByRole("link", { name: "All projects" }).click();
    await page.getByRole("heading", { name: "Projekt testowy" }).waitFor();

    await page.getByRole("button", { name: "Zmień nazwę" }).click();
    const rename = page.getByRole("dialog", { name: "Zmień nazwę projektu" });
    await rename.getByLabel("Nazwa projektu").fill("Projekt po zmianie");
    await rename.getByRole("button", { name: "Zapisz" }).click();
    await page.getByRole("heading", { name: "Projekt po zmianie" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Otwórz projekt" }).getAttribute("href"), workspacePath);
    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    assert.match(await page.locator(".lh-header-project").textContent(), /Projekt po zmianie/);
    await page.getByRole("link", { name: "All projects" }).click();

    await page.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("navigation", { name: "Workspace stages" }).getByRole("link", { name: "Design", exact: true }).click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await page.getByRole("link", { name: "All projects" }).click();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Eksport odzyskiwania" }).click(),
    ]);
    const backup = await readFile(await download.path(), "utf8");
    assert.ok(backup.includes("Projekt po zmianie"));
    assert.match(download.suggestedFilename(), /\.json$/);

    await page.getByRole("button", { name: "Usuń projekt" }).click();
    await page.getByRole("dialog", { name: "Usuń projekt" }).getByRole("button", { name: "Anuluj" }).click();
    await page.getByRole("heading", { name: "Projekt po zmianie" }).waitFor();
    await page.getByRole("button", { name: "Usuń projekt" }).click();
    await page.getByRole("dialog", { name: "Usuń projekt" }).getByRole("button", { name: "Usuń projekt", exact: true }).click();
    await page.getByRole("heading", { name: "Projekt po zmianie" }).waitFor({ state: "detached" });
    await page.goto(base + workspacePath);
    await page.getByRole("alert").getByText("Projekt nie został znaleziony.").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS Chromium: create, reload, rename, create frame through WASM canvas, save/reopen, recovery export and delete");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
