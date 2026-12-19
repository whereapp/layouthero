import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "playwright-report.json");
const screenshotPath = path.join(here, "playwright-final.png");
const recoveryPath = path.join(here, "recovery-export.json");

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
  throw new Error("playwright package not found. Set PLAYWRIGHT_PATH or run pnpm install at workspace root.");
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
    const isStaticAsset =
      pathname.startsWith("/assets/") || pathname === "/lh_adapter.wasm" || pathname === "/sw.js"; // RS14 service worker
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
  route: "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId -> /projects",
  account: "none (lokalny projekt, bez konta ani AI)",
  chromium: null,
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

async function waitSaved(page) {
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
}

async function run() {
  assert.ok(
    fs.existsSync(path.join(distDir, "index.html")),
    `missing ${distDir}/index.html (run pnpm --filter web run build first)`,
  );

  const playwrightPath = findPlaywright();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
    report.chromium = browser.version();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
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

    // --- nowy projekt, bez konta ---
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByLabel("Nazwa projektu").fill("M1-12 Badanie");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    recordStep("new-project-no-account", { ok: true });

    // --- przejście do edytora ---
    await page
      .getByRole("navigation", { name: "Workspace stages" })
      .getByRole("link", { name: "Design", exact: true })
      .click();
    const canvas = page.getByRole("application", { name: "Design canvas" });
    await canvas.waitFor();
    const designUrl = page.url();
    assert.match(new URL(designUrl).pathname, /^\/p\/[^/]+\/design\/[^/]+$/);
    recordStep("open-design-route", { ok: true, pathname: new URL(designUrl).pathname });

    // --- edycja: ramka ---
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await revision(page), 2);
    recordStep("edit-create-frame", { ok: true, revision: 2 });

    // --- zapis (autosave po edycji; przycisk Zapisz wyłączony dopóki zapis nie dobiegnie końca) ---
    await waitSaved(page);
    assert.equal(await revision(page), 2);
    recordStep("save-explicit", { ok: true, revision: 2, note: "zapisano lokalnie po edycji ramki" });

    // --- cofnięcie w aktywnej sesji (usunąć ramkę) ---
    await canvas.focus();
    await page.keyboard.press("Control+Z");
    await page.getByText("Cofnięto. Nowa rewizja 3.").waitFor();
    await page.getByText("No layers on this page.").waitFor();
    await waitSaved(page);
    assert.equal(await revision(page), 3);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    recordStep("undo-active-session", { ok: true, revision: 3 });

    // --- edycja przed przeładowaniem, którą cofniemy i ponowimy po reload ---
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await waitSaved(page);
    const revBeforeReload = await revision(page);
    assert.equal(revBeforeReload, 4);
    recordStep("edit-before-reload", { ok: true, revision: revBeforeReload });

    // --- ponowne otwarcie (reload) i sprawdzenie dokumentu oraz trwałej historii ---
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("application", { name: "Design canvas" }).waitFor();
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByText("No layers on this page.").count(), 0);
    assert.equal(await revision(page), revBeforeReload);
    const undoAfterReload = page.getByRole("button", { name: "Cofnij", exact: true });
    const redoAfterReload = page.getByRole("button", { name: "Ponów", exact: true });
    await undoAfterReload.waitFor();
    await redoAfterReload.waitFor();
    assert.equal(
      await undoAfterReload.isDisabled(),
      false,
      "Cofnij powinien być aktywny po przeładowaniu, bo RS03 zapisuje historię",
    );
    assert.equal(await redoAfterReload.isDisabled(), true, "Ponów powinien być wyłączony po przeładowaniu");
    recordStep("reload-persists-document", {
      ok: true,
      revision: revBeforeReload,
      undoStackReset: false,
      undoEnabled: true,
      redoEnabled: false,
    });

    // --- cofnięcie i ponowienie edycji sprzed reload w nowej sesji ---
    await undoAfterReload.click();
    await page.getByText(`Cofnięto. Nowa rewizja ${revBeforeReload + 1}.`).waitFor();
    await page.getByText("No layers on this page.").waitFor();
    await waitSaved(page);
    assert.equal(await revision(page), revBeforeReload + 1);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    recordStep("undo-after-reload", { ok: true, revision: revBeforeReload + 1 });

    await page.getByRole("button", { name: "Ponów", exact: true }).click();
    await page.getByText(`Ponowiono. Nowa rewizja ${revBeforeReload + 2}.`).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    await waitSaved(page);
    const recoveryRevision = await revision(page);
    assert.equal(recoveryRevision, revBeforeReload + 2);
    recordStep("redo-after-reload", { ok: true, revision: recoveryRevision });

    // --- eksport kopii odzyskiwania z listy projektów ---
    await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    const originalId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);
    const original = page.getByRole("article").filter({ hasText: "M1-12 Badanie" });
    assert.equal(await page.getByRole("region", { name: "Podpowiedzi startowe" }).count(), 1);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      original.getByRole("button", { name: "Eksport odzyskiwania" }).click(),
    ]);
    assert.equal(download.suggestedFilename(), `layouthero-recovery-${originalId}.json`);
    await download.saveAs(recoveryPath);
    assert.ok(fs.existsSync(recoveryPath), "kopia odzyskiwania nie została pobrana");
    const recoveryJson = JSON.parse(fs.readFileSync(recoveryPath, "utf8"));
    const snapshot = recoveryJson.activeSnapshot;
    assert.ok(snapshot && snapshot.documentJson, "kopia odzyskiwania zawiera migawkę dokumentu");
    const docJson = JSON.parse(snapshot.documentJson);
    assert.ok(docJson && docJson.manifest, "migawka zawiera manifest dokumentu");
    assert.equal(docJson.manifest.revision, snapshot.documentRevision);
    assert.equal(docJson.manifest.revision, recoveryRevision);
    recordStep("export-recovery", { ok: true, path: path.relative(repoDir, recoveryPath), revision: docJson.manifest.revision });

    assert.equal(recoveryJson.projectId, originalId);
    assert.equal(docJson.manifest.project_id, originalId);
    assert.equal(docJson.manifest.title, "M1-12 Badanie");
    assert.ok(docJson.manifest.pages[0].nodes.some(n => n.kind === "frame" && n.name === "Frame 1"));
    const chooseRecovery = async () => {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.getByRole("button", { name: "Odtwórz kopię jako nowy projekt" }).click(),
      ]);
      return chooser;
    };
    await (await chooseRecovery()).setFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{") });
    await page.getByRole("alert").filter({ hasText: "Nie udało się odtworzyć" }).waitFor();
    assert.equal(await original.count(), 1);
    await (await chooseRecovery()).setFiles(recoveryPath);
    await original.nth(1).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await original.nth(1).waitFor();
    assert.equal(await original.count(), 2);
    const copy = original.filter({ hasNot: page.locator(`a[href="/p/${originalId}/plan"]`) });
    await page.screenshot({ path: path.join(here, "projects-recovery.png"), fullPage: true });
    const [copyDownload] = await Promise.all([
      page.waitForEvent("download"),
      copy.getByRole("button", { name: "Eksport odzyskiwania" }).click(),
    ]);
    const copyBundle = JSON.parse(fs.readFileSync(await copyDownload.path(), "utf8"));
    const restored = JSON.parse(copyBundle.activeSnapshot.documentJson);
    assert.equal(copyBundle.baseRevision, 1);
    assert.equal(copyBundle.activeSnapshot.documentRevision, recoveryRevision);
    assert.notEqual(copyBundle.projectId, originalId);
    assert.notEqual(copyBundle.documentId, recoveryJson.documentId);
    assert.deepEqual(restored, {
      ...docJson,
      manifest: {
        ...docJson.manifest,
        project_id: copyBundle.projectId,
        document_id: copyBundle.documentId,
        updated_at: restored.manifest.updated_at,
      },
    });
    await copy.getByRole("link", { name: "Otwórz projekt" }).click();
    await page.getByRole("navigation", { name: "Workspace stages" }).getByRole("link", { name: "Design", exact: true }).click();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.notEqual(new URL(page.url()).pathname, new URL(designUrl).pathname);
    assert.equal(await revision(page), recoveryRevision);
    recordStep("restore-copy-after-reload", { ok: true, revision: recoveryRevision });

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
