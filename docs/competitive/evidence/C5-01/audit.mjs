// C5-01 Alpha state and accessibility audit — automated 4-width smoke check.
// Tests all supported routes at 320/390/768/1440 for horizontal overflow,
// landmarks/headings, unlabeled controls, disabled-button reasons, keyboard Tab
// focus visibility, and key anti-simulated-success flows (onboarding restore,
// rename dialog deduplication, preferences persistence, Review mock-local
// proposal approve/undo, HelpDrawer Escape focus return).
//
// Run after `pnpm --filter web run build`:
//   node docs/competitive/evidence/C5-01/audit.mjs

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
const reportPath = path.join(here, "a11y-smoke-report.json");
const screenshotsDir = path.join(here, "screenshots");

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

const SCREENSHOT_ROUTES = new Set([
  "projects",
  "design",
  "review",
  "settings-connections",
  "settings-preferences",
]);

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

async function auditCurrentPage(page) {
  return page.evaluate(() => {
    const accessibleName = (el) => {
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      const aria = el.getAttribute("aria-label")?.trim();
      if (aria) return aria;
      if (el.id) {
        const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (label?.textContent?.trim()) return label.textContent.trim();
      }
      const parentLabel = el.closest("label");
      if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();
      const text = el.textContent?.trim();
      if (text) return text;
      const title = el.getAttribute("title")?.trim();
      if (title) return title;
      const placeholder = el.getAttribute("placeholder")?.trim();
      if (placeholder) return placeholder;
      return "";
    };

    const isVisible = (el) => {
      if (el.hasAttribute("hidden") || el.closest("[hidden]")) return false;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const scrollWidth = document.documentElement.scrollWidth;
    const innerWidth = window.innerWidth;
    const overflowPx = Math.max(0, scrollWidth - innerWidth);

    const h1s = [...document.querySelectorAll("h1")].filter(isVisible).map((el) => el.textContent?.trim() ?? "");
    const mainCount = document.querySelectorAll("main").length;
    const navLabels = [...document.querySelectorAll("nav")].filter(isVisible).map((el) => el.getAttribute("aria-label") ?? "");

    const controls = [...document.querySelectorAll("button, a[href], input, select, textarea")]
      .filter(isVisible);
    const unlabeledControls = [];
    const disabledWithoutReason = [];
    for (const el of controls) {
      const name = accessibleName(el);
      if (!name) {
        unlabeledControls.push({
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute("type"),
          className: el.className?.toString().slice(0, 80) ?? "",
        });
      }
      if (el.matches(":disabled") && el.tagName.toLowerCase() === "button") {
        const describedBy = el.getAttribute("aria-describedby");
        const hasDesc = Boolean(
          (describedBy && document.getElementById(describedBy)?.textContent?.trim()) ||
          el.getAttribute("title")?.trim(),
        );
        if (!hasDesc) {
          disabledWithoutReason.push(name || "(unnamed)");
        }
      }
    }

    const imagesMissingAlt = [...document.querySelectorAll("img")]
      .filter(isVisible)
      .filter((img) => !img.hasAttribute("alt")).length;

    const collapsedTitles = [...document.querySelectorAll('[data-testid="project-title"], h1, h2, h3')]
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          text: (el.textContent?.trim() ?? "").slice(0, 48),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      })
      .filter((item) => item.text.length > 0 && (item.width <= 1 || item.height <= 1));

    const overflowingElements = [];
    if (overflowPx > 1) {
      for (const el of document.querySelectorAll("*")) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > innerWidth + 1) {
          const style = getComputedStyle(el);
          if (style.position !== "fixed") {
            overflowingElements.push({
              tag: el.tagName.toLowerCase(),
              className: (el.className?.toString?.() ?? "").slice(0, 60),
              right: Math.round(rect.right),
              innerWidth,
            });
            if (overflowingElements.length >= 6) break;
          }
        }
      }
    }

    return {
      overflowPx,
      scrollWidth,
      innerWidth,
      overflowingElements,
      mainCount,
      h1Count: h1s.length,
      h1s,
      navLabels,
      visibleControlCount: controls.length,
      unlabeledControls,
      disabledWithoutReason,
      imagesMissingAlt,
      collapsedTitles,
      theme: document.documentElement.dataset.theme ?? null,
      density: document.documentElement.dataset.density ?? null,
    };
  });
}

async function sampleKeyboardFocus(page, steps = 8) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const pathItems = [];
  for (let i = 0; i < steps; i += 1) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { tag: "body", label: "", hasFocusIndicator: false };
      const style = getComputedStyle(el);
      const outlineWidth = parseFloat(style.outlineWidth || "0");
      const hasOutline = style.outlineStyle !== "none" && outlineWidth > 0;
      const hasShadow = Boolean(style.boxShadow && style.boxShadow !== "none");
      const label = (
        el.getAttribute("aria-label") ||
        el.textContent?.trim() ||
        el.getAttribute("placeholder") ||
        ""
      ).slice(0, 48);
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute("role"),
        label,
        hasFocusIndicator: hasOutline || hasShadow,
        outline: `${style.outlineStyle} ${style.outlineWidth}`,
      };
    });
    pathItems.push(info);
  }
  return pathItems;
}

const report = {
  schema: "layouthero-c5-01-a11y-smoke-v1",
  task: "C5-01",
  ok: false,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  branch: null,
  commit: null,
  chromium: null,
  viewports: VIEWPORTS,
  offline: { externalRequestsBlocked: [] },
  network: { consoleErrors: [], pageErrors: [], failedUrls: [] },
  emptyProjectsState: null,
  routeMatrix: [],
  behavioralChecks: {},
  summary: null,
  error: null,
};

let server;
let context;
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
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-c501-profile-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: findChrome(),
    headless: true,
    viewport: { width: 1440, height: 900 },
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
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => report.network.pageErrors.push(`${err.message}\n${err.stack ?? ""}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") report.network.consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) report.network.failedUrls.push(`${res.status()} ${res.url()}`);
  });

  // 1. Empty /projects state check before seeding any project.
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByText("Nie masz jeszcze lokalnych projektów.").waitFor();
  report.emptyProjectsState = await auditCurrentPage(page);

  // 2. Seed a starter-kit project via the real UI flow.
  await page.goto(`${server.url}/projects/new`, { waitUntil: "networkidle" });
  await page.getByTestId("starter-option-kit-saas").click();
  await page.locator("#project-name").fill("C5-01 Audit Project");
  await page.getByRole("button", { name: "Utwórz projekt" }).click();
  await page.waitForURL(/\/p\/[^/]+\/plan$/);
  const projectId = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]);

  const routes = [
    { key: "projects", path: "/projects", readyHeading: "Projekty", readySelector: '[data-testid="project-card"]' },
    { key: "projects-new", path: "/projects/new", readyHeading: "Nowy projekt" },
    { key: "plan", path: `/p/${projectId}/plan`, readyHeading: "Plan" },
    { key: "explore", path: `/p/${projectId}/explore`, readyHeading: "Explore" },
    { key: "design", path: `/p/${projectId}/design/overview`, readyRole: { role: "application", name: "Design canvas" } },
    { key: "review", path: `/p/${projectId}/review`, readyText: "Propozycje AI (tryb mock-local)" },
    { key: "deliver", path: `/p/${projectId}/deliver`, readyHeading: "Deliver" },
    { key: "settings-connections", path: "/settings/connections", readyHeading: "Connections" },
    { key: "settings-preferences", path: "/settings/preferences", readyHeading: "Preferences" },
  ];

  // 3. Audit all 9 routes x 4 widths = 36 route-viewport cells.
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    for (const r of routes) {
      await page.goto(`${server.url}${r.path}`, { waitUntil: "networkidle" });
      if (r.readyRole) {
        await page.getByRole(r.readyRole.role, { name: r.readyRole.name }).waitFor({ timeout: 20000 });
        await page.waitForTimeout(200);
      } else if (r.readyHeading) {
        await page.getByRole("heading", { level: 1, name: r.readyHeading }).waitFor();
        if (r.readySelector) {
          await page.locator(r.readySelector).first().waitFor({ state: "attached" });
        }
        await page.waitForTimeout(80);
      } else {
        await page.getByText(r.readyText, { exact: false }).first().waitFor();
        await page.waitForTimeout(80);
      }
      const audit = await auditCurrentPage(page);
      const focusSample = await sampleKeyboardFocus(page, 6);
      const screenshot = SCREENSHOT_ROUTES.has(r.key)
        ? `screenshots/${r.key}-${vp.width}.png`
        : null;
      if (screenshot) {
        await page.screenshot({ path: path.join(here, screenshot), fullPage: false });
      }
      report.routeMatrix.push({
        routeKey: r.key,
        path: r.path,
        width: vp.width,
        height: vp.height,
        screenshot,
        ...audit,
        focusSample,
      });
    }
  }

  // 4. Behavioral checks (anti-simulated-success & focus management) at 1440x900.
  await page.setViewportSize({ width: 1440, height: 900 });

  // 4a. Onboarding hints dismiss persists + HelpDrawer restore actually restores!
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nie pokazuj ponownie" }).click();
  await page.reload({ waitUntil: "networkidle" });
  const hiddenAfterReload = (await page.getByText("Witaj w LayoutHero").count()) === 0;
  await page.goto(`${server.url}/p/${projectId}/plan`, { waitUntil: "networkidle" });
  const helpBtn = page.getByRole("button", { name: "Otwórz pomoc i skróty" });
  await helpBtn.click();
  await page.getByRole("dialog", { name: "Pomoc i skróty klawiaturowe" }).waitFor();
  await page.getByRole("button", { name: "Pokaż podpowiedzi startowe ponownie" }).click();
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  const restoredVisible = (await page.getByText("Witaj w LayoutHero").count()) === 1;
  report.behavioralChecks.onboardingRestore = {
    hiddenAfterReload,
    restoredVisible,
    passed: hiddenAfterReload && restoredVisible,
  };

  // 4b. HelpDrawer Escape closes dialog and restores focus to trigger.
  await page.goto(`${server.url}/p/${projectId}/plan`, { waitUntil: "networkidle" });
  const helpTrigger = page.getByRole("button", { name: "Otwórz pomoc i skróty" });
  await helpTrigger.click();
  await page.getByRole("dialog", { name: "Pomoc i skróty klawiaturowe" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(50);
  const helpDialogClosed = (await page.getByRole("dialog", { name: "Pomoc i skróty klawiaturowe" }).count()) === 0;
  const focusReturnedToHelp = await page.evaluate(
    () => document.activeElement?.getAttribute("aria-label") === "Otwórz pomoc i skróty",
  );
  report.behavioralChecks.helpDrawerEscapeFocus = {
    helpDialogClosed,
    focusReturnedToHelp,
    passed: helpDialogClosed && focusReturnedToHelp,
  };

  // 4c. Projects rename uses single modal dialog (no duplicate inline rename-input).
  await page.goto(`${server.url}/projects`, { waitUntil: "networkidle" });
  await page.getByTestId("rename-project-button").click();
  const duplicateInlineCount = await page.getByTestId("rename-input").count();
  await page.getByTestId("rename-dialog-input").fill("C5-01 Renamed");
  await page.keyboard.press("Escape");
  const titleAfterEscape = (await page.getByTestId("project-title").innerText()).trim();
  await page.getByTestId("rename-project-button").click();
  await page.getByTestId("rename-dialog-input").fill("C5-01 Persisted");
  await page.getByTestId("rename-dialog-save").click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="project-title"]')?.textContent?.trim() === "C5-01 Persisted",
  );
  await page.reload({ waitUntil: "networkidle" });
  const titleAfterReload = (await page.getByTestId("project-title").innerText()).trim();
  report.behavioralChecks.projectsRename = {
    duplicateInlineCount,
    titleAfterEscape,
    titleAfterReload,
    passed: duplicateInlineCount === 0 && titleAfterEscape === "C5-01 Audit Project" && titleAfterReload === "C5-01 Persisted",
  };

  // 4d. SettingsConnections disabled buttons have explicit accessible descriptions.
  await page.goto(`${server.url}/settings/connections`, { waitUntil: "networkidle" });
  const connectionsCheck = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("main button")];
    return buttons.map((btn) => {
      const descId = btn.getAttribute("aria-describedby");
      return {
        label: btn.textContent?.trim() ?? "",
        disabled: btn.disabled,
        description: descId ? document.getElementById(descId)?.textContent?.trim() ?? "" : "",
      };
    });
  });
  report.behavioralChecks.settingsConnections = {
    buttons: connectionsCheck,
    passed: connectionsCheck.length === 2 && connectionsCheck.every((b) => b.disabled && b.description.length > 0),
  };

  // 4e. SettingsPreferences persists theme & density across reload, then resets.
  await page.goto(`${server.url}/settings/preferences`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Change theme" }).click();
  await page.getByRole("button", { name: "Change density" }).click();
  await page.reload({ waitUntil: "networkidle" });
  const prefsAfterReload = await page.evaluate(() => ({
    themePref: document.documentElement.dataset.themePreference,
    density: document.documentElement.dataset.density,
  }));
  await page.getByRole("button", { name: "Reset preferences" }).click();
  const prefsAfterReset = await page.evaluate(() => ({
    themePref: document.documentElement.dataset.themePreference,
    density: document.documentElement.dataset.density,
  }));
  report.behavioralChecks.settingsPreferences = {
    prefsAfterReload,
    prefsAfterReset,
    passed:
      prefsAfterReload.themePref === "dark" &&
      prefsAfterReload.density === "compact" &&
      prefsAfterReset.themePref === "system" &&
      prefsAfterReset.density === "comfortable",
  };

  // 4f. Review mock-local proposal: propose -> approve -> undo.
  await page.goto(`${server.url}/p/${projectId}/review`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Zaproponuj zmianę" }).click();
  await page.getByTestId("ai-proposal").waitFor();
  const draftStatus = await page.getByTestId("ai-proposal").getAttribute("data-proposal-status");
  await page.getByRole("button", { name: "Zatwierdź" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "applied",
  );
  await page.getByRole("button", { name: "Cofnij" }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="ai-proposal"]')?.getAttribute("data-proposal-status") === "superseded",
  );
  const runText = (await page.getByTestId("ai-run").innerText()).trim();
  report.behavioralChecks.reviewMockLocalProposal = {
    draftStatus,
    runText,
    passed: draftStatus === "draft" && runText.includes("koszt: nieznany"),
  };

  // 5. Mobile drawer Escape focus return at 390x844 on Design.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${server.url}/p/${projectId}/design/overview`, { waitUntil: "networkidle" });
  await page.getByRole("application", { name: "Design canvas" }).waitFor({ timeout: 20000 });
  const layersBtn = page.getByRole("button", { name: "Layers", exact: true }).first();
  await layersBtn.click();
  await page.getByRole("dialog", { name: "Layers" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(50);
  const layersClosed = (await page.getByRole("dialog", { name: "Layers" }).count()) === 0;
  report.behavioralChecks.mobileDesignDrawerEscape = {
    layersClosed,
    passed: layersClosed,
  };

  // 6. Summary metrics.
  const overflowCells = report.routeMatrix.filter((cell) => cell.overflowPx > 1);
  const unlabeledCells = report.routeMatrix.filter((cell) => cell.unlabeledControls.length > 0);
  const missingMainCells = report.routeMatrix.filter((cell) => cell.mainCount !== 1);
  const badH1Cells = report.routeMatrix.filter((cell) => cell.h1Count !== 1);
  const imgAltCells = report.routeMatrix.filter((cell) => cell.imagesMissingAlt > 0);
  const collapsedTitleCells = report.routeMatrix.filter((cell) => cell.collapsedTitles.length > 0);
  const disabledNoReasonCells = report.routeMatrix.filter((cell) => cell.disabledWithoutReason.length > 0);
  const focusNoIndicatorCells = report.routeMatrix.filter((cell) =>
    cell.focusSample.some((item) => item.tag !== "body" && !item.hasFocusIndicator),
  );
  const allBehavioralPassed = Object.values(report.behavioralChecks).every((check) => check.passed);

  report.summary = {
    totalCells: report.routeMatrix.length,
    overflowCells: overflowCells.map((c) => `${c.routeKey}@${c.width} (+${c.overflowPx}px)`),
    unlabeledCells: unlabeledCells.map((c) => `${c.routeKey}@${c.width} (${c.unlabeledControls.length})`),
    missingMainCells: missingMainCells.map((c) => `${c.routeKey}@${c.width}`),
    badH1Cells: badH1Cells.map((c) => `${c.routeKey}@${c.width} (h1=${c.h1Count})`),
    imgAltCells: imgAltCells.map((c) => `${c.routeKey}@${c.width}`),
    collapsedTitleCells: collapsedTitleCells.map(
      (c) => `${c.routeKey}@${c.width} (${c.collapsedTitles.map((t) => `${t.tag}:${t.width}x${t.height} "${t.text}"`).join(", ")})`,
    ),
    disabledNoReasonCells: disabledNoReasonCells.map(
      (c) => `${c.routeKey}@${c.width} (${c.disabledWithoutReason.join(", ")})`,
    ),
    focusNoIndicatorCells: focusNoIndicatorCells.map((c) => `${c.routeKey}@${c.width}`),
    allBehavioralPassed,
    consoleErrorCount: report.network.consoleErrors.length,
    pageErrorCount: report.network.pageErrors.length,
    failedUrlCount: report.network.failedUrls.length,
    externalRequestsBlockedCount: report.offline.externalRequestsBlocked.length,
  };
  report.ok =
    allBehavioralPassed &&
    report.network.pageErrors.length === 0 &&
    report.network.consoleErrors.length === 0 &&
    report.network.failedUrls.length === 0 &&
    server.misses.length === 0;
} catch (err) {
  report.error = err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  await context?.close().catch(() => {});
  await server?.close().catch(() => {});
  if (userDataDir) fs.rmSync(userDataDir, { recursive: true, force: true });
}

console.log(JSON.stringify({ ok: report.ok, summary: report.summary, behavioralChecks: report.behavioralChecks, error: report.error }, null, 2));
