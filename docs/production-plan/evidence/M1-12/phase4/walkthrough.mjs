// Local phase-4 browser walkthrough for M1-12 page management on the normal editor route.
// Run from the repository root after `pnpm --filter web run build`:
//   node docs/production-plan/evidence/M1-12/phase4/walkthrough.mjs
//
// Scope: local static apps/web/dist on 127.0.0.1, fresh temporary persistent Chromium profile.
// No account, no external network, no paid services, no product code changes.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../../..");
const distDir = path.join(repoDir, "apps/web/dist");
const screenshotsDir = path.join(here, "screenshots");
const reportPath = path.join(here, "report.json");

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

async function revision(page) {
  const text = await page.getByText(/^Revision \d+$/).textContent();
  return Number(String(text).replace("Revision ", ""));
}

async function waitSaved(page) {
  await page.getByText("Zapisano lokalnie", { exact: true }).waitFor({ timeout: 15000 });
}

async function stageLink(page, name) {
  await page
    .getByRole("navigation", { name: "Workspace stages" })
    .getByRole("link", { name, exact: true })
    .click();
}

const report = {
  schema: "layouthero-m1-12-phase4-walkthrough-v1",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  route:
    "/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/overview -> /p/:projectId/design/:pageId -> reload -> overview deep link",
  chromium: null,
  profile: { mode: "fresh temporary persistent Chromium user-data-dir", removedAfterRun: false },
  account: "none",
  network: {
    externalRequests: [],
    consoleErrors: [],
    pageErrors: [],
    failedUrls: [],
  },
  checks: [],
  serverMisses: [],
  error: null,
};

const checkSpecs = [
  ["overview-default", "Overview route opens page 1 with the page bar"],
  ["create-page", "Create a new page and navigate to it"],
  ["rename-page", "Validate and rename the active page"],
  ["draw-second-page", "Draw on the second page and target that page"],
  ["switch-pages", "Switch among pages and keep layers per page"],
  ["save-reopen", "Save locally, reload, and open the overview deep link"],
  ["undo-redo", "Undo and redo page rename and frame creation"],
  ["undo-create-page-redirect", "Undo page creation removes the active page and redirects safely"],
];
const results = new Map();
function setResult(id, data) {
  if (!checkSpecs.some(([key]) => key === id)) throw new Error(`unknown check id ${id}`);
  results.set(id, { id, ...data });
}

function screenshotRel(file) {
  return `phase4/screenshots/${file}`;
}

async function shot(page, file) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotsDir, file), fullPage: false });
  return screenshotRel(file);
}

async function pageBar(page) {
  const bar = page.getByRole("region", { name: "Strony projektu" });
  await bar.waitFor();
  return bar;
}

async function tab(page, name) {
  return (await pageBar(page)).getByRole("button", { name: `Strona ${name}`, exact: true });
}

async function activeTabName(page) {
  const bar = await pageBar(page);
  const active = bar.locator('button[aria-current="page"]');
  const count = await active.count();
  assert.equal(count, 1, "expected exactly one active page tab");
  const label = (await active.getAttribute("aria-label")) ?? "";
  return label.replace(/^Strona /, "");
}

async function canvas(page) {
  const view = page.getByRole("application", { name: "Design canvas" });
  await view.waitFor({ timeout: 10000 });
  return view;
}

async function run() {
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), `missing ${distDir}/index.html`);

  report.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: repoDir })
    .toString()
    .trim();
  report.commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoDir }).toString().trim();

  const playwrightPath = findPlaywright();
  const executablePath = findChrome();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const server = await startAppServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-phase4-profile-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      executablePath,
      headless: true,
      viewport: { width: 1440, height: 900 },
    });
    report.chromium = context.browser()?.version() ?? "chromium";
    const page = context.pages()[0] ?? (await context.newPage());

    page.on("pageerror", (err) => report.network.pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
    });
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(server.url) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        report.network.externalRequests.push(`${req.method()} ${url}`);
      }
    });

    await page.goto(`${server.url}/`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Projekty", exact: true }).waitFor();
    await page.getByRole("link", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Nowy projekt", exact: true }).waitFor();
    await page.getByLabel("Nazwa projektu").fill("Phase 4 Pages");
    await page.getByRole("button", { name: "Utwórz projekt" }).click();
    await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
    const projectId = new URL(page.url()).pathname.split("/")[2];
    assert.ok(projectId, "project id missing from /p/:id/plan");
    await stageLink(page, "Design");
    await canvas(page);
    const overviewPath = `/p/${projectId}/design/overview`;
    assert.equal(new URL(page.url()).pathname, overviewPath);

    // 1. Overview deep link maps to page 1 and exposes page controls.
    const initialRev = await revision(page);
    assert.equal(await activeTabName(page), "Page 1");
    const bar = await pageBar(page);
    const initialButtons = await bar.locator("button").evaluateAll((buttons) =>
      buttons.map((button) => ({
        name: (button.getAttribute("aria-label") ?? button.textContent ?? "").trim(),
        current: button.getAttribute("aria-current"),
      })),
    );
    assert.ok(initialButtons.some((button) => button.name === "Nowa strona"));
    assert.ok(initialButtons.some((button) => button.name === "Zmień nazwę"));
    const overviewScreenshot = await shot(page, "01-overview-page-bar.png");
    setResult("overview-default", {
      name: "Overview route opens page 1 with the page bar",
      status: "passed",
      actual: {
        path: new URL(page.url()).pathname,
        activePage: "Page 1",
        revision: initialRev,
        pageBarButtons: initialButtons,
      },
      evidence: [overviewScreenshot],
      placeholders: [],
    });

    // 2. Create a page; it gets a stable id in the route and becomes active.
    await bar.getByRole("button", { name: "Nowa strona", exact: true }).click();
    await tab(page, "Page 2").then((locator) => locator.waitFor());
    await page.waitForFunction(
      (project) => new URL(location.href).pathname.startsWith(`/p/${project}/design/`),
      projectId,
    );
    const page2Id = new URL(page.url()).pathname.split("/")[4];
    assert.ok(page2Id && page2Id !== "overview", "second page must have its own stable id");
    assert.equal(await activeTabName(page), "Page 2");
    assert.equal(new URL(page.url()).pathname, `/p/${projectId}/design/${page2Id}`);
    const createScreenshot = await shot(page, "02-page-created.png");
    const createdRev = await revision(page);
    setResult("create-page", {
      name: "Create a new page and navigate to it",
      status: "passed",
      actual: {
        overviewPath,
        page2Id,
        path: new URL(page.url()).pathname,
        activePage: "Page 2",
        revision: createdRev,
      },
      evidence: [createScreenshot],
      placeholders: [],
    });

    // 3. Rename validation, then rename page 2 to Landing.
    const page2Bar = await pageBar(page);
    await page2Bar.getByRole("button", { name: "Zmień nazwę", exact: true }).click();
    const nameInput = page2Bar.getByLabel("Nazwa strony", { exact: true });
    await nameInput.waitFor();
    assert.equal(await nameInput.inputValue(), "Page 2");
    await nameInput.fill("   ");
    await page2Bar.getByRole("button", { name: "Zapisz nazwę", exact: true }).click();
    const validationAlert = page2Bar.getByRole("alert");
    await validationAlert.waitFor();
    const validationText = (await validationAlert.innerText()).trim();
    assert.equal(validationText, "Nazwa strony nie może być pusta.");
    assert.equal(await revision(page), createdRev);
    assert.equal(await activeTabName(page), "Page 2");

    await nameInput.fill("Landing");
    await page2Bar.getByRole("button", { name: "Zapisz nazwę", exact: true }).click();
    await tab(page, "Landing").then((locator) => locator.waitFor());
    assert.equal(await activeTabName(page), "Landing");
    assert.equal(await page2Bar.getByLabel("Nazwa strony").count(), 0);
    assert.equal(new URL(page.url()).pathname, `/p/${projectId}/design/${page2Id}`);
    const renamedRev = await revision(page);
    const renameScreenshot = await shot(page, "03-page-renamed.png");
    setResult("rename-page", {
      name: "Validate and rename the active page",
      status: "passed",
      actual: {
        invalidNameAlert: validationText,
        invalidNameRevisionUnchanged: createdRev,
        renamedTo: "Landing",
        activePage: "Landing",
        pageId: page2Id,
        revision: renamedRev,
      },
      evidence: [renameScreenshot],
      placeholders: [],
    });

    // 4. Draw on the second page and check it targets that page.
    const page2Canvas = await canvas(page);
    await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
    await page2Canvas.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor({ timeout: 10000 });
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
    const drawnRev = await revision(page);
    assert.equal(await activeTabName(page), "Landing");
    assert.equal(new URL(page.url()).pathname, `/p/${projectId}/design/${page2Id}`);
    const drawScreenshot = await shot(page, "04-second-page-frame.png");
    setResult("draw-second-page", {
      name: "Draw on the second page and target that page",
      status: "passed",
      actual: {
        action: "Toolbar Frame (F) + canvas Enter on Landing",
        activePage: "Landing",
        path: new URL(page.url()).pathname,
        layerVisibleOnSecondPage: "Frame 1",
        revision: drawnRev,
      },
      evidence: [drawScreenshot],
      placeholders: [],
    });

    // 5. Switch pages and verify layer isolation and URL targeting.
    await (await tab(page, "Page 1")).click();
    await page.waitForFunction(
      ({ project, second }) => {
        const pathname = new URL(location.href).pathname;
        return (
          pathname.startsWith(`/p/${project}/design/`) &&
          pathname !== `/p/${project}/design/overview` &&
          pathname !== `/p/${project}/design/${second}`
        );
      },
      { project: projectId, second: page2Id },
    );
    const page1Id = new URL(page.url()).pathname.split("/")[4];
    assert.ok(page1Id && page1Id !== "overview" && page1Id !== page2Id, "page 1 id missing");
    await canvas(page);
    assert.equal(await activeTabName(page), "Page 1");
    assert.equal(
      await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(),
      0,
      "Frame 1 must not appear on page 1",
    );
    const page1Screenshot = await shot(page, "05-page-1-switched.png");

    await (await tab(page, "Landing")).click();
    await page.waitForFunction(
      (target) => new URL(location.href).pathname === target,
      `/p/${projectId}/design/${page2Id}`,
    );
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await activeTabName(page), "Landing");
    const backScreenshot = await shot(page, "06-landing-switched-back.png");
    setResult("switch-pages", {
      name: "Switch among pages and keep layers per page",
      status: "passed",
      actual: {
        page1: { id: page1Id, active: "Page 1", frameVisible: false },
        page2: { id: page2Id, active: "Landing", frameVisible: true },
        routes: [
          `/p/${projectId}/design/${page1Id}`,
          `/p/${projectId}/design/${page2Id}`,
        ],
      },
      evidence: [page1Screenshot, backScreenshot],
      placeholders: [],
    });

    // 6. Save, reload, and verify overview deep link plus persisted pages.
    await waitSaved(page);
    const savedRev = await revision(page);
    await page.reload({ waitUntil: "networkidle" });
    await canvas(page);
    await pageBar(page);
    assert.equal(await activeTabName(page), "Landing");
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(new URL(page.url()).pathname, `/p/${projectId}/design/${page2Id}`);

    await page.goto(`${server.url}${overviewPath}`, { waitUntil: "networkidle" });
    await canvas(page);
    await pageBar(page);
    assert.equal(new URL(page.url()).pathname, overviewPath);
    assert.equal(await activeTabName(page), "Page 1");
    assert.equal(await page.getByRole("treeitem", { name: /Frame 1, frame/i }).count(), 0);
    const reopenedOverviewScreenshot = await shot(page, "07-reopened-overview.png");

    await (await tab(page, "Landing")).click();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    assert.equal(await activeTabName(page), "Landing");
    const reopenedLandingScreenshot = await shot(page, "08-reopened-landing.png");
    setResult("save-reopen", {
      name: "Save locally, reload, and open the overview deep link",
      status: "passed",
      actual: {
        savedRevision: savedRev,
        savedStatus: "Zapisano lokalnie",
        reloadedPath: `/p/${projectId}/design/${page2Id}`,
        reloadedActivePage: "Landing",
        reloadedFrameVisible: true,
        overviewPath,
        overviewActivePage: "Page 1",
        overviewFrameVisible: false,
        reopenedPages: ["Page 1", "Landing"],
      },
      evidence: [reopenedOverviewScreenshot, reopenedLandingScreenshot],
      placeholders: [],
    });

    // 7. Undo/redo persisted history after reload.
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.getByText(/Cofnięto\. Nowa rewizja \d+\./).waitFor();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor({ state: "detached" });
    assert.equal(await activeTabName(page), "Landing");
    const undoFrameRev = await revision(page);

    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await (await tab(page, "Page 2")).waitFor();
    assert.equal(await activeTabName(page), "Page 2");
    assert.equal(new URL(page.url()).pathname, `/p/${projectId}/design/${page2Id}`);
    const undoRenameRev = await revision(page);
    const undoRenameScreenshot = await shot(page, "09-undo-rename.png");

    await page.getByRole("button", { name: "Ponów", exact: true }).click();
    await (await tab(page, "Landing")).waitFor();
    assert.equal(await activeTabName(page), "Landing");
    const redoRenameRev = await revision(page);
    const redoRenameScreenshot = await shot(page, "10-redo-rename.png");

    await page.getByRole("button", { name: "Ponów", exact: true }).click();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor();
    const redoFrameRev = await revision(page);
    const redoFrameScreenshot = await shot(page, "11-redo-frame.png");
    setResult("undo-redo", {
      name: "Undo and redo page rename and frame creation",
      status: "passed",
      actual: {
        afterUndoFrame: { revision: undoFrameRev, frameVisible: false, activePage: "Landing" },
        afterUndoRename: { revision: undoRenameRev, activePage: "Page 2" },
        afterRedoRename: { revision: redoRenameRev, activePage: "Landing" },
        afterRedoFrame: {
          revision: redoFrameRev,
          frameVisible: true,
          activePage: "Landing",
        },
      },
      evidence: [undoRenameScreenshot, redoRenameScreenshot, redoFrameScreenshot],
      placeholders: [],
    });

    // 8. Undo creation of the active page: route must fall back to overview.
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.getByRole("treeitem", { name: /Frame 1, frame/i }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await (await tab(page, "Page 2")).waitFor();
    await page.getByRole("button", { name: "Cofnij", exact: true }).click();
    await page.waitForFunction(
      (target) => new URL(location.href).pathname === target,
      overviewPath,
    );
    await canvas(page);
    assert.equal(await activeTabName(page), "Page 1");
    assert.equal(await (await tab(page, "Page 2")).count(), 0);
    const redirectRev = await revision(page);
    const redirectScreenshot = await shot(page, "12-undo-create-page-redirect.png");

    await page.getByRole("button", { name: "Ponów", exact: true }).click();
    await (await tab(page, "Page 2")).waitFor();
    assert.equal(new URL(page.url()).pathname, overviewPath);
    assert.equal(await activeTabName(page), "Page 1");
    setResult("undo-create-page-redirect", {
      name: "Undo page creation removes the active page and redirects safely",
      status: "passed",
      actual: {
        afterUndoCreatePage: {
          path: overviewPath,
          activePage: "Page 1",
          page2Removed: true,
          revision: redirectRev,
        },
        afterRedoCreatePage: {
          path: overviewPath,
          activePage: "Page 1",
          page2Restored: true,
        },
      },
      evidence: [redirectScreenshot],
      placeholders: [],
    });

    report.serverMisses = server.misses;
    report.ok =
      report.network.consoleErrors.length === 0 &&
      report.network.pageErrors.length === 0 &&
      report.network.failedUrls.length === 0 &&
      report.network.externalRequests.length === 0 &&
      report.checks.every((check) => check.status === "passed");
  } finally {
    if (context) await context.close().catch(() => {});
    await server.close().catch(() => {});
    fs.rmSync(userDataDir, { recursive: true, force: true });
    report.profile.removedAfterRun = !fs.existsSync(userDataDir);
  }
}

try {
  await run();
} catch (error) {
  report.ok = false;
  report.error = error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
} finally {
  report.finishedAt = new Date().toISOString();
  report.checks = checkSpecs.map(([id, name]) => {
    const result = results.get(id);
    if (result) return result;
    return {
      id,
      name,
      status: "failed",
      actual: { error: "Not reached because the walkthrough stopped before this step." },
      evidence: [],
      placeholders: [],
    };
  });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        error: report.error,
        checks: report.checks.map(({ id, status }) => ({ id, status })),
        report: path.relative(repoDir, reportPath),
      },
      null,
      2,
    ),
  );
}

process.exit(report.ok ? 0 : 1);
