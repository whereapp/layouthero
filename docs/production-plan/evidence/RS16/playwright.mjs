import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const reportPath = path.join(here, "rs16-report.json");
const DB_NAME = "layouthero-checkpoints";

function findPlaywright() {
  if (process.env.PLAYWRIGHT_PATH && fs.existsSync(process.env.PLAYWRIGHT_PATH)) {
    return process.env.PLAYWRIGHT_PATH;
  }
  const workspace = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(workspace)) return workspace;
  throw new Error("playwright package not found. Run pnpm install at workspace root.");
}

function startAppServer() {
  const mime = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".wasm": "application/wasm",
  };
  const misses = [];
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

const report = {
  ok: false,
  task: "RS16 / M5-01 view failure isolation and recovery",
  browser: null,
  steps: [],
  requests: { blocked: [], pageErrors: [], consoleErrors: [] },
  error: null,
};

function recordStep(name, detail) {
  report.steps.push({ name, ...detail });
}

async function launchProfile(chromium, userDataDir, errors) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = context.pages()[0] ?? (await context.newPage());
  attachErrors(page, errors);
  return { context, page };
}

function attachErrors(page, errors) {
  page.on("pageerror", (error) => errors.pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.consoleErrors.push(msg.text());
  });
}

async function createProjectWithFrame(page, baseUrl, title) {
  await page.goto(`${baseUrl}/projects`, { waitUntil: "networkidle" });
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
  const designUrl = page.url();
  const projectId = decodeURIComponent(new URL(designUrl).pathname.split("/")[2]);
  await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor();
  return { designUrl, projectId, canvas };
}

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

async function run() {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), "build web app first");
  const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;
  const server = await startAppServer();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-rs16-"));
  const errors = { pageErrors: [], consoleErrors: [] };
  let context = null;
  try {
    const launched = await launchProfile(chromium, profile, errors);
    context = launched.context;
    report.browser = context.browser()?.version() ?? null;
    const page = launched.page;
    const { designUrl, projectId, canvas } = await createProjectWithFrame(page, server.url, "RS16 View Error");

    // Unsaved edit: quota fault keeps revision 3 (Tekst 1) in memory.
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      window.__lhOriginalPut = original;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === "projects" || this.name === "checkpoints" || this.name === "history" || this.name === "journal") {
          throw new DOMException("Injected quota for RS16 unsaved state", "QuotaExceededError");
        }
        return original.apply(this, args);
      };
    });
    await page.getByRole("button", { name: "Text (T)", exact: true }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Tekst 1, text/i }).waitFor();
    assert.equal(await revision(page), 3);
    await page.getByRole("button", { name: "Zapisz", exact: true }).click();
    await page.getByText(/Brak miejsca w magazynie lokalnym/).waitFor();

    // Force inspector exception and download the latest good recovery copy.
    await page.evaluate(() => sessionStorage.setItem("layouthero:view-fault", "inspector"));
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).click();
    const inspectorFallback = page.getByTestId("view-error-inspector");
    await inspectorFallback.waitFor();
    assert.equal(await inspectorFallback.getAttribute("data-safe-mode"), "false");
    assert.match(await inspectorFallback.textContent(), /Widok „Inspektor” napotkał błąd/);
    assert.match(await inspectorFallback.textContent(), /Wstrzyknięta awaria widoku: inspector/);
    assert.equal(await page.getByRole("application", { name: "Design canvas" }).isVisible(), true);
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await revision(page), 3);
    await page.screenshot({ path: path.join(here, "rs16-inspector-fallback.png") });

    const downloadPromise = page.waitForEvent("download");
    await inspectorFallback.getByRole("button", { name: "Pobierz kopię odzyskiwania" }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    const recovery = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
    fs.writeFileSync(path.join(here, "rs16-recovery-export.json"), JSON.stringify(recovery, null, 2) + "\n");
    assert.equal(recovery.bundleType, "layouthero-recovery");
    assert.equal(recovery.bundleVersion, 1);
    assert.equal(recovery.baseRevision, 2);
    assert.equal(recovery.activeSnapshot.source, "unsaved");
    const unsavedDoc = JSON.parse(recovery.activeSnapshot.documentJson);
    const unsavedNodes = unsavedDoc.manifest.pages[0].nodes.map((node) => node.name).sort();
    assert.deepEqual(unsavedNodes, ["Frame 1", "Tekst 1"]);
    assert.equal(unsavedDoc.manifest.revision, 3);
    const fallbackDoc = recovery.committedFallback
      ? JSON.parse(recovery.committedFallback.documentJson)
      : null;
    await inspectorFallback.getByTestId("view-recovery-status").waitFor();
    assert.match(await inspectorFallback.getByTestId("view-recovery-status").textContent(), /Pobrano kopię odzyskiwania/);
    recordStep("inspector-exception-isolated-and-recovery-downloaded", {
      ok: true,
      expected: "inspector exception is caught inside the Inspector panel; canvas, layers, revision 3 unsaved edits and save bar stay intact; recovery download contains the latest good unsaved copy incl. Frame 1 and Tekst 1",
      result: {
        projectId,
        fallbackText: await inspectorFallback.textContent(),
        revision: await revision(page),
        treeNodes: ["Frame 1", "Tekst 1"],
        canvasVisible: true,
        recoveryStatus: await inspectorFallback.getByTestId("view-recovery-status").textContent(),
        recovery: {
          type: recovery.bundleType,
          version: recovery.bundleVersion,
          baseRevision: recovery.baseRevision,
          activeSnapshotSource: recovery.activeSnapshot.source,
          fileName: download.suggestedFilename(),
          unsavedDocumentRevision: unsavedDoc.manifest.revision,
          unsavedNodes,
          committedFallbackRevision: fallbackDoc?.manifest?.revision ?? null,
          committedFallbackNodes: fallbackDoc?.manifest?.pages?.[0]?.nodes?.map((node) => node.name) ?? [],
        },
        artifact: "docs/production-plan/evidence/RS16/rs16-recovery-export.json",
      },
    });

    // Negative: second failure opens safe mode without reload loop.
    await page.evaluate(() => {
      window.__rs16Marker = "still-same-document";
    });
    let navigations = 0;
    page.on("framenavigated", () => {
      navigations += 1;
    });
    await inspectorFallback.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await page.locator('[data-testid="view-error-inspector"][data-safe-mode="true"]').waitFor();
    const safeFallback = page.getByTestId("view-error-inspector");
    assert.match(await safeFallback.textContent(), /Tryb bezpieczny/);
    assert.match(await safeFallback.textContent(), /Nie przeładowano karty, więc nie ma pętli restartów/);
    await page.getByTestId("safe-mode-banner").waitFor();
    assert.equal(await page.evaluate(() => window.__rs16Marker), "still-same-document");
    assert.equal(navigations, 0);
    assert.equal(await page.getByRole("tab", { name: "Library", exact: true }).count(), 0);
    assert.equal(await page.getByRole("treeitem", { name: /Tekst 1, text/i }).count(), 1);
    assert.equal(await revision(page), 3);
    await page.screenshot({ path: path.join(here, "rs16-safe-mode.png") });
    recordStep("second-failure-opens-safe-mode-without-restart-loop", {
      ok: true,
      expected: "clicking retry with the fault still active enters extension-free safe mode; the page does not reload or restart-loop; unsaved Tekst 1 and revision 3 stay in memory",
      result: {
        safeMode: await safeFallback.getAttribute("data-safe-mode"),
        safeModeBanner: await page.getByTestId("safe-mode-banner").textContent(),
        navigationEventsAfterRetry: navigations,
        windowMarker: await page.evaluate(() => window.__rs16Marker),
        libraryTabCount: await page.getByRole("tab", { name: "Library", exact: true }).count(),
        revision: await revision(page),
        treeNodes: ["Frame 1", "Tekst 1"],
        fallbackText: await safeFallback.textContent(),
      },
    });

    // Exit safe mode clears faults and restores normal view in place.
    await safeFallback.getByRole("button", { name: "Wyłącz tryb bezpieczny" }).click();
    await page.getByRole("tab", { name: "Library", exact: true }).waitFor();
    assert.equal(await page.getByTestId("safe-mode-banner").count(), 0);
    assert.equal(await page.getByTestId("view-error-inspector").count(), 0);
    recordStep("safe-mode-exit-restores-normal-panels", {
      ok: true,
      expected: "explicit safe-mode exit clears injected fault and failure counters, restores Library tab and inspector without reload",
      result: {
        libraryTabVisible: true,
        inspectorFallbackCount: 0,
        safeModeBannerCount: 0,
        navigationEventsAfterRetry: navigations,
        windowMarker: await page.evaluate(() => window.__rs16Marker),
      },
    });

    // Renderer isolation in a fresh tab (separate sessionStorage).
    const rendererTab = await context.newPage();
    attachErrors(rendererTab, errors);
    await rendererTab.goto(designUrl, { waitUntil: "networkidle" });
    await rendererTab.getByRole("application", { name: "Design canvas" }).waitFor();
    assert.equal(await revision(rendererTab), 2);
    await rendererTab.evaluate(() => sessionStorage.setItem("layouthero:view-fault", "renderer"));
    await rendererTab.getByRole("button", { name: "Hand (H)", exact: true }).click();
    const rendererFallback = rendererTab.getByTestId("view-error-renderer");
    await rendererFallback.waitFor();
    assert.match(await rendererFallback.textContent(), /Widok „Renderer” napotkał błąd/);
    assert.equal(await rendererTab.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 1);
    assert.match(await rendererTab.locator('aside[aria-label="Inspector"]').textContent(), /Inspector/);
    const rendererDownloadPromise = rendererTab.waitForEvent("download");
    await rendererFallback.getByRole("button", { name: "Pobierz kopię odzyskiwania" }).click();
    await rendererDownloadPromise;
    await rendererTab.getByText("Zapisano lokalnie", { exact: true }).waitFor();
    recordStep("renderer-exception-isolated", {
      ok: true,
      expected: "renderer exception is caught inside the canvas boundary; layers, inspector and save bar remain usable and recovery download works",
      result: {
        fallbackText: await rendererFallback.textContent(),
        layersPresent: true,
        inspectorPresent: true,
        revisionBeforeFault: 2,
        revisionControlRemainsOutsideBrokenRenderer: false,
        recoveryDownloaded: true,
        note: "Revision label belongs to the renderer viewport, so it is replaced by the renderer fallback; save status and recovery download still work.",
      },
    });
    await rendererTab.close();

    // Whole-shell isolation in a fresh tab.
    const shellTab = await context.newPage();
    attachErrors(shellTab, errors);
    await shellTab.goto(designUrl, { waitUntil: "networkidle" });
    await shellTab.getByRole("application", { name: "Design canvas" }).waitFor();
    await shellTab.evaluate(() => sessionStorage.setItem("layouthero:view-fault", "shell"));
    await shellTab.reload({ waitUntil: "networkidle" });
    const shellFallback = shellTab.getByTestId("view-error-shell");
    await shellFallback.waitFor();
    assert.match(await shellFallback.textContent(), /Widok „Powłoka aplikacji” napotkał błąd/);
    assert.equal(await shellTab.getByRole("link", { name: /Przejdź do projektów i pobierz kopię odzyskiwania/ }).getAttribute("href"), "/projects");
    await shellTab.screenshot({ path: path.join(here, "rs16-shell-fallback.png") });
    let shellNavigations = 0;
    shellTab.on("framenavigated", () => {
      shellNavigations += 1;
    });
    await shellFallback.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await shellTab.locator('[data-testid="view-error-shell"][data-safe-mode="true"]').waitFor();
    assert.match(await shellTab.getByTestId("view-error-shell").textContent(), /Tryb bezpieczny/);
    assert.equal(shellNavigations, 0);
    await shellTab.getByTestId("view-error-shell").getByRole("button", { name: "Wyłącz tryb bezpieczny" }).click();
    await shellTab.getByRole("application", { name: "Design canvas" }).waitFor();
    recordStep("shell-exception-isolated-and-recovers", {
      ok: true,
      expected: "whole-shell exception shows fallback outside the shell with a link to projects/recovery; second failure enters safe mode without reload loop; explicit exit restores the app",
      result: {
        firstFallbackText: "Widok „Powłoka aplikacji” napotkał błąd.",
        recoveryLinkHref: "/projects",
        safeModeWithoutReload: true,
        navigationEventsAfterRetry: shellNavigations,
        restoredDesignCanvas: true,
      },
    });
    await shellTab.close();

    const unexpectedConsole = errors.consoleErrors.filter(
      (line) => !/favicon/i.test(line) && !/Wstrzyknięta awaria widoku|The above error occurred|React will try to recreate|Consider adding an error boundary|Error: Wstrzyknięta awaria/i.test(line),
    );
    assert.deepEqual(errors.pageErrors.filter((line) => !/Wstrzyknięta awaria widoku/.test(line)), []);
    assert.deepEqual(unexpectedConsole, []);
    const misses = server.misses.filter((item) => item !== "/favicon.ico" && item !== "/favicon.svg");
    assert.deepEqual(misses, []);
    report.requests.consoleErrors = errors.consoleErrors;
    report.requests.pageErrors = errors.pageErrors;
    report.ok = true;
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    fs.rmSync(profile, { recursive: true, force: true });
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
