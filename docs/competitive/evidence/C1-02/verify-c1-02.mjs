import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(here, "../../../..");
const webDir = path.join(repoDir, "apps/web");
const require = createRequire(path.join(webDir, "package.json"));
const wasmPath = path.join(repoDir, "target/wasm32-unknown-unknown/release/lh_adapter.wasm");
const m104FixturePath = path.join(repoDir, "benchmarks/native/adapter/fixtures/m1-04-rects.json");
const c104FixturePath = path.join(repoDir, "benchmarks/native/adapter/fixtures/c1-04-text-shapes.json");
const c104ExpectedPath = path.join(repoDir, "benchmarks/native/adapter/fixtures/c1-04-text-shapes.expected.json");

const VIEWPORTS = [
  { name: "320", width: 320, height: 700, mobilePanels: true },
  { name: "390", width: 390, height: 844, mobilePanels: true },
  { name: "768", width: 768, height: 1024, mobilePanels: true },
  { name: "1440", width: 1440, height: 900, mobilePanels: false },
];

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

function startStaticServer(rootDir, { spaFallback = false } = {}) {
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".wasm": "application/wasm",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
  };
  const misses = [];
  const server = http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const rel = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
    let resolved = path.resolve(rootDir, rel);
    if (resolved !== rootDir && !resolved.startsWith(`${rootDir}${path.sep}`)) {
      res.statusCode = 403;
      res.end("forbidden");
      return;
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      const isStatic = reqPath.startsWith("/assets/") || reqPath === "/lh_adapter.wasm";
      if (spaFallback && !isStatic) {
        resolved = path.resolve(rootDir, "index.html");
      } else {
        misses.push(reqPath);
        res.statusCode = 404;
        res.end("not found");
        return;
      }
    }
    res.setHeader("Content-Type", mimeTypes[path.extname(resolved)] ?? "application/octet-stream");
    fs.createReadStream(resolved).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("failed to bind server"));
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

async function buildHarness(outDir) {
  const viteEntry = require.resolve("vite");
  const reactEntry = require.resolve("@vitejs/plugin-react");
  const { build } = await import(pathToFileURL(viteEntry).href);
  const reactMod = await import(pathToFileURL(reactEntry).href);
  const workDir = path.dirname(outDir);
  const designFile = path.join(webDir, "src/routes/Design.tsx");
  const connectFile = path.join(webDir, "src/canvas/connectCanvas.ts");
  const selectionFile = path.join(webDir, "src/canvas/selection.ts");
  const snapFile = path.join(webDir, "src/canvas/snap.ts");
  const wasmFile = path.join(webDir, "src/canvas/wasmArtifact.ts");
  const indexCss = path.join(webDir, "src/index.css");

  fs.writeFileSync(
    path.join(workDir, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <title>C1-02 precision canvas harness</title>
  </head>
  <body>
    <main class="lh-main"><div id="root"></div></main>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>
`,
  );
  fs.writeFileSync(
    path.join(workDir, "main.tsx"),
    `import * as React from "react";
import { createRoot } from "react-dom/client";
import { DocumentStore, fromJson } from "@layouthero/core";
import ${JSON.stringify(indexCss)};
import { applyCanvasCommand, previewCanvasCommand } from ${JSON.stringify(connectFile)};
import { topmostSelectable } from ${JSON.stringify(selectionFile)};
import { collectSnapTargets, snapMoveRect } from ${JSON.stringify(snapFile)};
import { loadCanvasRenderer } from ${JSON.stringify(wasmFile)};
import { Design } from ${JSON.stringify(designFile)};

(window as any).__c102Bench = { fromJson, loadCanvasRenderer, topmostSelectable, collectSnapTargets, snapMoveRect };

function CanvasHarness({ fixtureText }: { fixtureText: string }) {
  const [session] = React.useState(() => new DocumentStore({ document: fromJson(fixtureText) }));
  const [doc, setDoc] = React.useState(() => session.getDocument());
  const pageId = doc.manifest.pages[0]?.id.value ?? "";
  return (
    <Design
      document={doc}
      pageId={pageId}
      onPreview={(batch) => previewCanvasCommand(session, batch)}
      onCommand={(batch) => {
        const result = applyCanvasCommand(session, batch);
        if (result.ok) setDoc(session.getDocument());
        return result;
      }}
    />
  );
}

function HarnessApp() {
  const params = new URLSearchParams(window.location.search);
  const fixture = params.get("fixture") === "c104" ? "/c1-04-text-shapes.json" : "/m1-04-rects.json";
  const [text, setText] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    fetch(fixture)
      .then((res) => {
        if (!res.ok) throw new Error("fixture HTTP " + res.status);
        return res.text();
      })
      .then(setText)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [fixture]);
  if (error) return <p role="alert">{error}</p>;
  if (!text) return <p>Loading fixture…</p>;
  return <CanvasHarness fixtureText={text} />;
}

const root = document.getElementById("root");
if (!root) throw new Error("missing root");
createRoot(root).render(
  <React.StrictMode>
    <HarnessApp />
  </React.StrictMode>,
);
`,
  );
  await build({
    root: workDir,
    mode: "production",
    logLevel: "silent",
    plugins: [reactMod.default()],
    resolve: {
      alias: {
        react: path.join(webDir, "node_modules/react"),
        "react-dom": path.join(webDir, "node_modules/react-dom"),
        "@layouthero/core": path.join(repoDir, "packages/core/src/index.ts"),
        "@layouthero/renderer": path.join(repoDir, "packages/renderer/src/index.ts"),
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      target: "es2023",
    },
  });
}

function buildAppSeparateDir(outDir) {
  execFileSync("pnpm", ["--filter", "web", "exec", "tsc", "-b"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("pnpm", ["--filter", "web", "exec", "vite", "build", "--outDir", outDir, "--emptyOutDir"], {
    cwd: repoDir,
    stdio: "pipe",
  });
}

async function getCanvasSnapshot(page) {
  return page.evaluate(() => {
    const view = document.querySelector('[aria-label="Design canvas"]');
    if (!(view instanceof HTMLElement)) throw new Error("missing design canvas");
    const rect = view.getBoundingClientRect();
    const [cx, cy, zoom] = (view.dataset.camera ?? "").split(",").map(Number);
    const selEls = Array.from(view.querySelectorAll("[data-selection-id]"));
    const selections = selEls.map((el) => ({
      id: el.getAttribute("data-selection-id"),
      bounds: el.getAttribute("data-selection-bounds"),
    }));
    const guides = Array.from(view.querySelectorAll("[data-snap-axis]")).map((el) => ({
      axis: el.getAttribute("data-snap-axis"),
      value: el.getAttribute("data-snap-value"),
    }));
    return {
      camera: { x: cx, y: cy, zoom },
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      viewSizeAttr: view.dataset.viewSize ?? null,
      sceneRevisionAttr: view.dataset.sceneRevision ?? null,
      selections,
      guides,
    };
  });
}

async function worldToClient(page, worldX, worldY) {
  return page.evaluate(
    ({ worldX, worldY }) => {
      const view = document.querySelector('[aria-label="Design canvas"]');
      if (!(view instanceof HTMLElement)) throw new Error("missing design canvas");
      const rect = view.getBoundingClientRect();
      const world = view.querySelector(".lh-canvas-world");
      if (world instanceof HTMLElement) {
        const m = new DOMMatrix(window.getComputedStyle(world).transform);
        if (m.a > 0) {
          return {
            x: rect.left + m.e + worldX * m.a,
            y: rect.top + m.f + worldY * m.d,
            camera: { x: -m.e / m.a, y: -m.f / m.d, zoom: m.a },
          };
        }
      }
      const [cx, cy, zoom] = (view.dataset.camera ?? "").split(",").map(Number);
      return {
        x: rect.left + (worldX - cx) * zoom,
        y: rect.top + (worldY - cy) * zoom,
        camera: { x: cx, y: cy, zoom },
      };
    },
    { worldX, worldY },
  );
}

function p95(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return Math.round(sorted[idx] * 1000) / 1000;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function runK10DomAudit(page) {
  return page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll("[id]")).map((el) => el.id);
    const idCounts = new Map();
    for (const id of ids) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    const duplicateIds = Array.from(idCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([id, count]) => ({ id, count }));

    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const getAccessibleName = (el) => {
      const ariaLabel = el.getAttribute("aria-label")?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        if (el.labels && el.labels.length > 0) {
          const text = Array.from(el.labels).map((l) => l.textContent?.trim() ?? "").join(" ").trim();
          if (text) return text;
        }
        const wrappedLabel = el.closest("label");
        if (wrappedLabel?.textContent?.trim()) return wrappedLabel.textContent.trim();
      }
      return (el.textContent ?? "").trim();
    };

    const missingButtonNames = [];
    const smallTargets = [];
    for (const el of document.querySelectorAll('button, a[href], input, textarea, select, [role="application"], [role="tree"]')) {
      if (!(el instanceof HTMLElement) || !isVisible(el)) continue;
      const name = getAccessibleName(el);
      if (!name) {
        missingButtonNames.push({ tag: el.tagName, className: el.className, role: el.getAttribute("role") });
      }
      const rect = (
        el instanceof HTMLInputElement && el.type === "checkbox" && el.closest("label")
          ? el.closest("label")
          : el
      ).getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) {
        smallTargets.push({
          tag: el.tagName,
          name,
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }

    const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"))
      .filter((el) => el instanceof HTMLElement && isVisible(el))
      .map((el) => ({ level: Number(el.tagName[1]), text: (el.textContent ?? "").trim() }));

    const landmarks = {
      main: document.querySelectorAll("main, [role='main']").length,
      application: document.querySelectorAll("[role='application']").length,
      statusRegions: document.querySelectorAll("[role='status']").length,
    };

    const horizontalOverflowPx = Math.max(
      0,
      Math.round((document.documentElement.scrollWidth - window.innerWidth) * 100) / 100,
    );

    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      horizontalOverflowPx,
      duplicateIds,
      missingNamesCount: missingButtonNames.length,
      missingButtonNames,
      smallTargetsCount: smallTargets.length,
      smallTargets,
      headings,
      landmarks,
    };
  });
}

async function measureFrameStream(page, durationMs = 250) {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const deltas = [];
        let last = performance.now();
        const start = last;
        function tick(now) {
          deltas.push(now - last);
          last = now;
          if (now - start >= ms) {
            resolve(deltas);
          } else {
            requestAnimationFrame(tick);
          }
        }
        requestAnimationFrame(tick);
      }),
    durationMs,
  );
}

const k07 = {
  ok: false,
  chromium: null,
  wasmBytes: 0,
  buildMode: "separate-temp-outdir",
  viewports: {},
  c104ClippingAndEllipse: null,
  dynamicResizeNoStaleBounds: null,
  benchmark500Nodes: null,
};

const k10 = {
  ok: false,
  ruleSet: "WCAG 2.2 AA structural DOM + keyboard/focus verification (custom Chromium audit; axe-core not installed)",
  viewports: {},
};

const trace = [];
function logTrace(viewport, action, inputType, detail) {
  trace.push({ ts: new Date().toISOString(), viewport, action, inputType, ...detail });
}

async function run() {
  assert.ok(fs.existsSync(wasmPath), `missing wasm ${wasmPath}`);
  k07.wasmBytes = fs.statSync(wasmPath).size;

  const executablePath = findChrome();
  const playwrightPath = findPlaywright();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const { chromium } = playwrightMod.default ?? playwrightMod;

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-c1-02-"));
  const harnessWorkDir = path.join(workDir, "harness");
  const harnessDistDir = path.join(harnessWorkDir, "dist");
  const appDistDir = path.join(workDir, "app-dist");
  fs.mkdirSync(harnessWorkDir, { recursive: true });
  fs.mkdirSync(appDistDir, { recursive: true });

  await buildHarness(harnessDistDir);
  fs.copyFileSync(wasmPath, path.join(harnessDistDir, "lh_adapter.wasm"));
  fs.copyFileSync(m104FixturePath, path.join(harnessDistDir, "m1-04-rects.json"));
  fs.copyFileSync(c104FixturePath, path.join(harnessDistDir, "c1-04-text-shapes.json"));

  buildAppSeparateDir(appDistDir);

  const harnessServer = await startStaticServer(harnessDistDir);
  const appServer = await startStaticServer(appDistDir, { spaFallback: true });
  let browser;
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    k07.chromium = browser.version();

    // --- PART 1: Precision canvas & input across 320 / 390 / 768 / 1440 ---
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error" && !/favicon/i.test(m.text())) consoleErrors.push(m.text());
      });

      const tStart = performance.now();
      await page.goto(`${harnessServer.url}/?fixture=m104`, { waitUntil: "networkidle" });
      await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
      const coldReadyMs = Math.round((performance.now() - tStart) * 100) / 100;

      const canvas = page.getByRole("application", { name: "Design canvas" });
      const snapInitial = await getCanvasSnapshot(page);
      assert.ok(snapInitial.rect.width > 0 && snapInitial.rect.width <= vp.width);
      assert.equal(snapInitial.viewSizeAttr, `${Math.round(snapInitial.rect.width)}x${Math.round(snapInitial.rect.height)}`);
      assert.equal(snapInitial.sceneRevisionAttr, "7");
      logTrace(vp.name, "init-and-viewSize", "render", {
        coldReadyMs,
        canvasRect: snapInitial.rect,
        viewSizeAttr: snapInitial.viewSizeAttr,
        camera: snapInitial.camera,
      });

      // 1) Owned hit-test probes on m1-04-rects
      const cardPt = await worldToClient(page, 50, 30);
      await page.mouse.click(cardPt.x, cardPt.y);
      await page.getByText(/^Selected Card\./).waitFor();
      await page.locator('[data-selection-id="card"]').waitFor();

      const badgePt = await worldToClient(page, 22, 66);
      await page.mouse.click(badgePt.x, badgePt.y);
      await page.getByText(/Badge is locked/).waitFor();
      await page.getByText(/^Selected Canvas\./).waitFor();
      await page.locator('[data-selection-id="canvas"]').waitFor();

      // Ellipse hit: corner (11, 83) of orbit (10,82,20x20) misses orbit -> Canvas; center (20, 92) -> Orbit
      const orbitCornerPt = await worldToClient(page, 11, 83);
      await page.mouse.click(orbitCornerPt.x, orbitCornerPt.y);
      await page.getByText(/^Selected Canvas\./).waitFor();
      await page.locator('[data-selection-id="canvas"]').waitFor();

      const orbitCenterPt = await worldToClient(page, 20, 92);
      await page.mouse.click(orbitCenterPt.x, orbitCenterPt.y);
      await page.getByText(/^Selected Orbit\./).waitFor();
      await page.locator('[data-selection-id="orbit"]').waitFor();
      logTrace(vp.name, "hit-test-m104", "pointer", {
        card: true,
        lockedBadgeFallthroughToCanvas: true,
        ellipseCornerMisses: true,
        ellipseCenterHits: true,
      });

      // 2) Synthetic wheel trackpad 2D pan + cursor-anchored synthetic Ctrl+wheel pinch zoom + zero-delta no-op
      const beforePan = (await getCanvasSnapshot(page)).camera;
      await page.mouse.move(snapInitial.rect.left + snapInitial.rect.width / 2, snapInitial.rect.top + snapInitial.rect.height / 2);
      await page.mouse.wheel(30, 18);
      await page.waitForTimeout(40);
      const afterWheelPan = (await getCanvasSnapshot(page)).camera;
      const expectedPanDx = Math.round((30 / beforePan.zoom) * 10) / 10;
      const expectedPanDy = Math.round((18 / beforePan.zoom) * 10) / 10;
      assert.ok(Math.abs((afterWheelPan.x - beforePan.x) - expectedPanDx) <= 0.25);
      assert.ok(Math.abs((afterWheelPan.y - beforePan.y) - expectedPanDy) <= 0.25);

      const centerSx = snapInitial.rect.width / 2;
      const centerSy = snapInitial.rect.height / 2;
      const worldUnderBefore = {
        x: afterWheelPan.x + centerSx / afterWheelPan.zoom,
        y: afterWheelPan.y + centerSy / afterWheelPan.zoom,
      };
      // Zero-delta Ctrl+wheel must be no-op
      await page.evaluate(
        ({ clientX, clientY }) => {
          const view = document.querySelector('[aria-label="Design canvas"]');
          view.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 0, clientX, clientY }));
        },
        { clientX: snapInitial.rect.left + centerSx, clientY: snapInitial.rect.top + centerSy },
      );
      const afterZeroZoom = (await getCanvasSnapshot(page)).camera;
      assert.deepEqual(afterZeroZoom, afterWheelPan);

      // Synthetic trackpad pinch zoom (WheelEvent with ctrlKey: true, deltaY: -80)
      await page.evaluate(
        ({ clientX, clientY }) => {
          const view = document.querySelector('[aria-label="Design canvas"]');
          view.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -80, clientX, clientY }));
        },
        { clientX: snapInitial.rect.left + centerSx, clientY: snapInitial.rect.top + centerSy },
      );
      const afterPinchZoom = (await getCanvasSnapshot(page)).camera;
      assert.ok(afterPinchZoom.zoom > afterWheelPan.zoom);
      const worldUnderAfter = {
        x: afterPinchZoom.x + centerSx / afterPinchZoom.zoom,
        y: afterPinchZoom.y + centerSy / afterPinchZoom.zoom,
      };
      const anchorDrift = Math.hypot(worldUnderAfter.x - worldUnderBefore.x, worldUnderAfter.y - worldUnderBefore.y);
      assert.ok(anchorDrift < 0.35, `zoom anchor drifted ${anchorDrift}`);
      logTrace(vp.name, "synthetic-trackpad-wheel", "synthetic-wheel", {
        panDelta: { dx: 30, dy: 18, observedCamDx: afterWheelPan.x - beforePan.x, observedCamDy: afterWheelPan.y - beforePan.y },
        zeroDeltaZoomNoOp: true,
        pinchCtrlWheelZoomBefore: afterWheelPan.zoom,
        pinchCtrlWheelZoomAfter: afterPinchZoom.zoom,
        cursorAnchorDriftWorldPx: Math.round(anchorDrift * 1000) / 1000,
      });

      // Fit page, then Zoom out 3x + Hand (H) drag pan so [0..360] fits cleanly even at 320px
      await page.getByRole("button", { name: "Fit page" }).click();
      await page.getByRole("button", { name: "Zoom out" }).click();
      await page.getByRole("button", { name: "Zoom out" }).click();
      await page.getByRole("button", { name: "Zoom out" }).click();
      const beforeHandPan = (await getCanvasSnapshot(page)).camera;
      await page.getByRole("button", { name: "Hand (H)" }).click();
      const handStartX = snapInitial.rect.left + snapInitial.rect.width * 0.7;
      const handStartY = snapInitial.rect.top + snapInitial.rect.height * 0.5;
      await page.mouse.move(handStartX, handStartY);
      await page.mouse.down();
      await page.mouse.move(handStartX - 80, handStartY, { steps: 4 });
      await page.mouse.up();
      const afterHandPan = (await getCanvasSnapshot(page)).camera;
      assert.ok(afterHandPan.x > beforeHandPan.x + 40, `Hand pan failed at ${vp.name}`);
      logTrace(vp.name, "hand-drag-pan", "pointer", {
        beforeX: beforeHandPan.x,
        afterX: afterHandPan.x,
        zoom: afterHandPan.zoom,
      });

      // 3) Create two rects by pointer drag (with Alt to bypass snap on creation), then drag-move with snap, Escape cancel, commit, verify NO stale bounds, resize handle, arrow nudge
      await page.getByRole("button", { name: "Prostokąt (R)" }).click();
      const r1Start = await worldToClient(page, 200, 10);
      const r1End = await worldToClient(page, 260, 50);
      await page.keyboard.down("Alt");
      await page.mouse.move(r1Start.x, r1Start.y);
      await page.mouse.down();
      await page.mouse.move(r1End.x, r1End.y, { steps: 4 });
      await page.mouse.up();
      await page.getByText("Revision 8", { exact: true }).waitFor();

      const r2Start = await worldToClient(page, 290, 70);
      const r2End = await worldToClient(page, 340, 110);
      await page.mouse.move(r2Start.x, r2Start.y);
      await page.mouse.down();
      await page.mouse.move(r2End.x, r2End.y, { steps: 4 });
      await page.mouse.up();
      await page.keyboard.up("Alt");
      await page.getByText("Revision 9", { exact: true }).waitFor();

      // Switch to Select (V) and read exact committed bounds of Rect 1 and Rect 2
      await page.getByRole("button", { name: "Select (V)" }).click();
      const r2InitBounds = (await getCanvasSnapshot(page)).selections[0].bounds.split(",").map(Number);
      const r1Pt = await worldToClient(page, 230, 30);
      await page.mouse.click(r1Pt.x, r1Pt.y);
      const r1Bounds = (await getCanvasSnapshot(page)).selections[0].bounds.split(",").map(Number);
      const r2Center = await worldToClient(page, r2InitBounds[0] + r2InitBounds[2] / 2, r2InitBounds[1] + r2InitBounds[3] / 2);
      // Drag Rect 2 so its left/top lands 1 world px from Rect 1's left/top -> snaps cleanly to (r1Bounds[0], r1Bounds[1])
      const targetWorldCenterX = r1Bounds[0] + 1 + r2InitBounds[2] / 2;
      const targetWorldCenterY = r1Bounds[1] + 1 + r2InitBounds[3] / 2;
      const snapTargetClient = await worldToClient(page, targetWorldCenterX, targetWorldCenterY);

      // First try drag + Escape cancel -> no revision change
      await page.mouse.move(r2Center.x, r2Center.y);
      await page.mouse.down();
      await page.mouse.move(snapTargetClient.x, snapTargetClient.y, { steps: 6 });
      const snapPreview = await getCanvasSnapshot(page);
      assert.ok(snapPreview.guides.length > 0, `expected snap guides during drag preview at ${vp.name}`);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.getByText("Revision 9", { exact: true }).waitFor();

      // Drag & commit with snap
      const dragT0 = performance.now();
      const rAFPromise = measureFrameStream(page, 220).catch(() => []);
      await page.mouse.move(r2Center.x, r2Center.y);
      await page.mouse.down();
      await page.mouse.move(snapTargetClient.x, snapTargetClient.y, { steps: 8 });
      const previewDuringDrag = await getCanvasSnapshot(page);
      const xGuide = previewDuringDrag.guides.find((g) => g.axis === "x");
      const yGuide = previewDuringDrag.guides.find((g) => g.axis === "y");
      assert.ok(xGuide && Math.abs(Number(xGuide.value) - r1Bounds[0]) < 0.5, `unexpected x guide: ${JSON.stringify(previewDuringDrag.guides)}`);
      const yTopOrBottomMatch =
        yGuide &&
        (Math.abs(Number(yGuide.value) - r1Bounds[1]) < 0.5 ||
          Math.abs(Number(yGuide.value) - (r1Bounds[1] + r1Bounds[3])) < 0.5);
      assert.ok(yTopOrBottomMatch, `unexpected y guide: ${JSON.stringify(previewDuringDrag.guides)}`);
      await page.mouse.up();
      await page.getByText("Revision 10", { exact: true }).waitFor();
      const dragDurationMs = Math.round((performance.now() - dragT0) * 100) / 100;
      const frameDeltas = await rAFPromise;

      const afterMove = await getCanvasSnapshot(page);
      assert.equal(afterMove.sceneRevisionAttr, "10");
      const movedBounds = afterMove.selections[0]?.bounds.split(",").map(Number);
      assert.ok(movedBounds && Math.abs(movedBounds[0] - Number(xGuide.value)) < 0.01);
      const snappedToBottom = Math.abs(Number(yGuide.value) - (r1Bounds[1] + r1Bounds[3])) < 0.5;
      const expectedMovedY = snappedToBottom ? Number(yGuide.value) - r2InitBounds[3] : Number(yGuide.value);
      assert.ok(movedBounds && Math.abs(movedBounds[1] - expectedMovedY) < 0.05);

      // Stale bounds check: old Rect 2 center MUST miss; new center MUST hit
      const oldR2Pt = await worldToClient(page, r2InitBounds[0] + r2InitBounds[2] / 2, r2InitBounds[1] + r2InitBounds[3] / 2);
      await page.mouse.click(oldR2Pt.x, oldR2Pt.y);
      assert.equal((await getCanvasSnapshot(page)).selections.length, 0, "old bounds must not still hit");

      const newR2Pt = await worldToClient(page, movedBounds[0] + r2InitBounds[2] / 2, movedBounds[1] + r2InitBounds[3] / 2);
      await page.mouse.click(newR2Pt.x, newR2Pt.y);
      assert.equal(
        (await getCanvasSnapshot(page)).selections[0]?.bounds,
        afterMove.selections[0]?.bounds,
      );

      // Resize SE handle of Rect 2 (altKey bypassed snap so exact)
      const seHandle = page.locator('[data-handle="se"]').first();
      const seBox = await seHandle.boundingBox();
      assert.ok(seBox, "SE handle must be visible");
      await page.keyboard.down("Alt");
      await page.mouse.move(seBox.x + seBox.width / 2, seBox.y + seBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(seBox.x + seBox.width / 2 + 24, seBox.y + seBox.height / 2 + 16, { steps: 4 });
      await page.mouse.up();
      await page.keyboard.up("Alt");
      await page.getByText("Revision 11", { exact: true }).waitFor();
      const afterResize = await getCanvasSnapshot(page);
      const [, , rw, rh] = afterResize.selections[0].bounds.split(",").map(Number);
      assert.ok(rw > r2InitBounds[2] && rh > r2InitBounds[3], `expected resized dims > ${r2InitBounds[2]}x${r2InitBounds[3]}, got ${rw}x${rh}`);

      // Arrow nudge (+1px, Shift+Arrow +10px)
      await canvas.focus();
      await page.keyboard.press("ArrowRight");
      await page.getByText("Revision 12", { exact: true }).waitFor();
      const afterNudge1 = await getCanvasSnapshot(page);
      const xAfter1 = Number(afterNudge1.selections[0].bounds.split(",")[0]);
      assert.ok(Math.abs(xAfter1 - (movedBounds[0] + 1)) < 0.01);

      await page.keyboard.press("Shift+ArrowDown");
      await page.getByText("Revision 13", { exact: true }).waitFor();
      const afterNudge10 = await getCanvasSnapshot(page);
      const yAfter10 = Number(afterNudge10.selections[0].bounds.split(",")[1]);
      assert.ok(Math.abs(yAfter10 - (movedBounds[1] + 10)) < 0.01);

      logTrace(vp.name, "drag-snap-resize-nudge-no-stale", "pointer+keyboard", {
        escapeCancelled: true,
        snappedMoveBounds: afterMove.selections[0].bounds,
        oldBoundsMissAfterMove: true,
        newBoundsHitAfterMove: true,
        resizedBounds: afterResize.selections[0].bounds,
        nudgeBounds: afterNudge10.selections[0].bounds,
        dragCommitMs: dragDurationMs,
        rafP95Ms: p95(frameDeltas),
        rafMedianMs: median(frameDeltas),
      });

      const auditHarness = await runK10DomAudit(page);
      assert.equal(auditHarness.horizontalOverflowPx, 0, `overflow at ${vp.name}: ${auditHarness.horizontalOverflowPx}`);
      assert.equal(auditHarness.duplicateIds.length, 0);
      assert.deepEqual(consoleErrors, []);
      assert.deepEqual(pageErrors, []);

      k07.viewports[vp.name] = {
        viewport: { width: vp.width, height: vp.height },
        coldReadyMs,
        dragCommitMs: dragDurationMs,
        rafFrameCount: frameDeltas.length,
        rafMedianMs: median(frameDeltas),
        rafP95Ms: p95(frameDeltas),
        horizontalOverflowPx: auditHarness.horizontalOverflowPx,
        canvasRect: snapInitial.rect,
        snapVerified: true,
        staleBoundsCheckPassed: true,
        syntheticWheelPanAndPinchZoomPassed: true,
        resizeHandlePassed: true,
        keyboardNudgePassed: true,
      };
      await context.close();
    }

    // --- PART 1b: c1-04-text-shapes clipping & ellipse precision at 320 and 1440 ---
    {
      const c104Expected = JSON.parse(fs.readFileSync(c104ExpectedPath, "utf8"));
      const probeResults = [];
      for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();
        await page.goto(`${harnessServer.url}/?fixture=c104`, { waitUntil: "networkidle" });
        await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });
        const probes =
          vp.width >= 768
            ? [
                { x: 259, y: 183, expectedName: "clip-child-rect", expectedId: "clip_child_rect" },
                { x: 260, y: 183, expectedName: "Canvas", expectedId: "canvas" },
                { x: 265, y: 185, expectedName: "Canvas", expectedId: "canvas" },
                { x: 72, y: 12, expectedName: "Canvas", expectedId: "canvas" },
                { x: 88, y: 24, expectedName: "BadgeEllipse", expectedId: "badge_ellipse" },
              ]
            : [
                { x: 250, y: 175, expectedName: "clip-child-rect", expectedId: "clip_child_rect" },
                { x: 265, y: 185, expectedName: "Canvas", expectedId: "canvas" },
                { x: 72, y: 12, expectedName: "Canvas", expectedId: "canvas" },
                { x: 88, y: 24, expectedName: "BadgeEllipse", expectedId: "badge_ellipse" },
              ];
        for (const probe of probes) {
          const pt = await worldToClient(page, probe.x, probe.y);
          await page.mouse.click(pt.x, pt.y);
          const got = await page.evaluate(() => ({
            status: document.querySelector(".lh-canvas-status")?.textContent,
            sel: Array.from(document.querySelectorAll("[data-selection-id]")).map((e) => e.getAttribute("data-selection-id")),
          }));
          if (!new RegExp(`^Selected ${probe.expectedName}\\.`).test(got.status ?? "")) {
            throw new Error(`Probe ${vp.name} (${probe.x},${probe.y}) -> client (${pt.x.toFixed(2)},${pt.y.toFixed(2)}) cam=${JSON.stringify(pt.camera)} got=${JSON.stringify(got)}, expected=${probe.expectedName}`);
          }
          await page.locator(`[data-selection-id="${probe.expectedId}"]`).waitFor();
          probeResults.push({ viewport: vp.name, ...probe, ok: true });
        }
        await context.close();
      }
      k07.c104ClippingAndEllipse = {
        expectedHitCountInFixture: c104Expected.hit.length,
        browserClickProbes: probeResults,
      };
    }

    // --- PART 1c: Dynamic viewport resize (1440 -> 768 -> 390 -> 320) & 500-node Chromium K07 benchmark ---
    {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.goto(`${harnessServer.url}/?fixture=m104`, { waitUntil: "networkidle" });
      await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });

      const resizeSteps = [];
      for (const vp of [VIEWPORTS[3], VIEWPORTS[2], VIEWPORTS[1], VIEWPORTS[0]]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(80);
        const snap = await getCanvasSnapshot(page);
        const overflow = await page.evaluate(
          () => Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        );
        assert.equal(overflow, 0, `dynamic resize overflow at ${vp.name}`);
        assert.equal(
          snap.viewSizeAttr,
          `${Math.round(snap.rect.width)}x${Math.round(snap.rect.height)}`,
          `stale viewSizeAttr at ${vp.name}`,
        );
        resizeSteps.push({
          viewport: vp.name,
          viewSizeAttr: snap.viewSizeAttr,
          camera: snap.camera,
          overflow,
        });
      }
      k07.dynamicResizeNoStaleBounds = resizeSteps;

      // 500-node synthetic Chromium WASM projectShapes + hitTest + owned topmostSelectable + snap + canvas putImageData draw
      const benchResult = await page.evaluate(async () => {
        const api = window.__c102Bench;
        const baseDoc = api.fromJson(await (await fetch("/m1-04-rects.json")).text());
        const nodes = [];
        const rootIds = [];
        for (let i = 0; i < 500; i += 1) {
          const id = `n-${i}`;
          rootIds.push({ value: id });
          nodes.push({
            id: { value: id },
            kind: i % 5 === 0 ? "ellipse" : "rect",
            name: `Node ${i}`,
            parent_id: null,
            children: [],
            visible: true,
            locked: false,
            geometry: {
              x: (i % 25) * 32,
              y: Math.floor(i / 25) * 24,
              width: 24,
              height: 18,
              rotation: 0,
            },
            layout: { kind: "none" },
            size_mode: ["fixed", "fixed"],
            min: [0, 0],
            max: [10000, 10000],
            paint: { kind: "solid", r: (i * 37) % 255, g: (i * 73) % 255, b: 180, a: 255 },
            asset_ref: null,
            component_ref: null,
            overrides: {},
            semantic_role: null,
          });
        }
        const doc500 = {
          ...baseDoc,
          manifest: {
            ...baseDoc.manifest,
            pages: [{ id: { value: "page-500" }, name: "500 nodes", nodes, ordered_root_ids: rootIds }],
          },
        };
        const renderer = await api.loadCanvasRenderer();
        const page500 = doc500.manifest.pages[0];
        const offscreen = document.createElement("canvas");
        offscreen.width = 840;
        offscreen.height = 520;
        const ctx = offscreen.getContext("2d");

        const projectTimes = [];
        const drawTimes = [];
        let lastScene = null;
        for (let runIdx = 0; runIdx < 12; runIdx += 1) {
          const t0 = performance.now();
          lastScene = renderer.projectShapes(doc500, 840, 520);
          const t1 = performance.now();
          const img = ctx.createImageData(lastScene.width, lastScene.height);
          img.data.set(lastScene.rgba);
          ctx.putImageData(img, 0, 0);
          const t2 = performance.now();
          if (runIdx >= 2) {
            projectTimes.push(t1 - t0);
            drawTimes.push(t2 - t1);
          }
        }

        const wasmHitTimes = [];
        const ownedHitTimes = [];
        const snapTimes = [];
        const targets = api.collectSnapTargets(page500, lastScene.nodes, ["n-0"]);
        let parityMismatches = 0;

        for (let i = 0; i < 100; i += 1) {
          const px = (i % 25) * 32 + 12;
          const py = Math.floor((i * 5) % 20) * 24 + 9;
          const t0 = performance.now();
          const wHit = renderer.hitTest(px, py);
          const t1 = performance.now();
          const oHit = api.topmostSelectable(page500, lastScene.nodes, px, py).id;
          const t2 = performance.now();
          if (wHit !== oHit) parityMismatches += 1;
          wasmHitTimes.push(t1 - t0);
          ownedHitTimes.push(t2 - t1);

          const ts0 = performance.now();
          api.snapMoveRect({ x: px, y: py, width: 24, height: 18 }, targets, 1);
          snapTimes.push(performance.now() - ts0);
        }

        renderer.dispose();
        return {
          projectTimes,
          drawTimes,
          wasmHitTimes,
          ownedHitTimes,
          snapTimes,
          parityMismatches,
        };
      });
      assert.equal(benchResult.parityMismatches, 0, "500-node WASM vs owned hitTest parity mismatch");
      k07.benchmark500Nodes = {
        nodeCount: 500,
        projectWarmRuns: benchResult.projectTimes.length,
        projectMedianMs: median(benchResult.projectTimes),
        projectP95Ms: p95(benchResult.projectTimes),
        canvasDrawMedianMs: median(benchResult.drawTimes),
        canvasDrawP95Ms: p95(benchResult.drawTimes),
        wasmHitTestP95Ms: p95(benchResult.wasmHitTimes),
        ownedHitTestP95Ms: p95(benchResult.ownedHitTimes),
        snap500TargetsP95Ms: p95(benchResult.snapTimes),
        parityMismatches: benchResult.parityMismatches,
      };
      await context.close();
    }

    // --- PART 2: Full Production App K10 Accessibility & Focus at 320 / 390 / 768 / 1440 ---
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error" && !/favicon/i.test(m.text())) consoleErrors.push(m.text());
      });

      await page.goto(`${appServer.url}/projects`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Utwórz projekt" }).click();
      await page.getByLabel("Nazwa projektu").fill(`C1-02 ${vp.name}`);
      await page.getByRole("button", { name: "Utwórz projekt" }).click();
      await page.getByRole("heading", { name: "Plan", exact: true }).waitFor();
      await page.getByRole("navigation", { name: "Workspace stages" }).getByRole("link", { name: "Design", exact: true }).click();
      const canvas = page.getByRole("application", { name: "Design canvas" });
      await canvas.waitFor({ timeout: 30000 });

      // Create a Frame via keyboard on canvas, verifying real keyboard Tab focus-visible ring
      await page.getByRole("button", { name: "Frame (F)", exact: true }).click();
      for (let i = 0; i < 20; i += 1) {
        const isCanvas = await page.evaluate(
          () => document.activeElement?.getAttribute("aria-label") === "Design canvas",
        );
        if (isCanvas) break;
        await page.keyboard.press("Tab");
      }
      const focusRingCheck = await page.evaluate(() => {
        const el = document.querySelector('[aria-label="Design canvas"]');
        const style = el ? window.getComputedStyle(el) : null;
        return {
          activeTag: document.activeElement?.tagName,
          activeLabel: document.activeElement?.getAttribute("aria-label"),
          matchesFocusVisible: el ? el.matches(":focus-visible") : false,
          boxShadow: style?.boxShadow ?? null,
          tabIndex: el?.getAttribute("tabindex"),
        };
      });
      assert.equal(focusRingCheck.activeLabel, "Design canvas", `could not Tab to canvas at ${vp.name}`);
      assert.equal(focusRingCheck.matchesFocusVisible, true, `expected :focus-visible on canvas at ${vp.name}`);
      assert.notEqual(focusRingCheck.boxShadow, "none", `expected visible focus ring boxShadow at ${vp.name}`);
      await page.keyboard.press("Enter");
      await page.getByText("Revision 2", { exact: true }).waitFor();
      await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });

      // Test keyboard LayerTree & mobile Drawer focus trap + restore
      let drawerFocusCheck = null;
      if (vp.mobilePanels) {
        const layersBtn = page.getByRole("button", { name: "Layers", exact: true });
        await layersBtn.focus();
        await layersBtn.click();
        const dialog = page.getByRole("dialog", { name: "Layers" });
        await dialog.waitFor();
        const tree = dialog.getByRole("tree", { name: "Layers" });
        await tree.waitFor();
        await page.waitForFunction(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
        await page.keyboard.press("Enter");
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        const restoredToLayersBtn = await page.evaluate(
          () => document.activeElement?.textContent?.trim() === "Layers",
        );

        const inspectorBtn = page.getByRole("button", { name: "Inspector", exact: true });
        await inspectorBtn.click();
        const inspDialog = page.getByRole("dialog", { name: "Inspector" });
        await inspDialog.waitFor();
        const inspAudit = await runK10DomAudit(page);
        assert.equal(inspAudit.duplicateIds.length, 0, `duplicate IDs when Inspector drawer open at ${vp.name}`);
        await page.keyboard.press("Escape");
        await inspDialog.waitFor({ state: "detached" });
        const restoredToInspectorBtn = await page.evaluate(
          () => document.activeElement?.textContent?.trim() === "Inspector",
        );

        drawerFocusCheck = {
          layersDrawerOpenedAndSelected: true,
          layersEscapeRestoredFocus: restoredToLayersBtn,
          inspectorDrawerDuplicateIds: inspAudit.duplicateIds.length,
          inspectorEscapeRestoredFocus: restoredToInspectorBtn,
        };
      } else {
        const tree = page.getByRole("tree", { name: "Layers" }).first();
        await tree.focus();
        await page.keyboard.press("Enter");
        await page.getByText("Selected Frame 1.", { exact: true }).waitFor();
        drawerFocusCheck = { desktopPanelsVisible: true, keyboardTreeSelected: true };
      }

      const domAudit = await runK10DomAudit(page);
      const screenshotFile = `design-${vp.name}.png`;
      await page.screenshot({ path: path.join(here, screenshotFile), fullPage: true });

      assert.equal(domAudit.duplicateIds.length, 0);
      assert.equal(domAudit.missingNamesCount, 0, `missing names at ${vp.name}: ${JSON.stringify(domAudit.missingButtonNames)}`);
      assert.equal(domAudit.horizontalOverflowPx, 0, `app overflow at ${vp.name}: ${domAudit.horizontalOverflowPx}`);
      assert.deepEqual(consoleErrors, []);
      assert.deepEqual(pageErrors, []);

      k10.viewports[vp.name] = {
        ...domAudit,
        canvasFocusCheck: focusRingCheck,
        panelAndFocusCheck: drawerFocusCheck,
        screenshot: screenshotFile,
      };
      await context.close();
    }

    assert.deepEqual(harnessServer.misses.filter((m) => m !== "/favicon.ico"), []);
    assert.deepEqual(appServer.misses.filter((m) => m !== "/favicon.ico"), []);

    k07.ok = true;
    k10.ok = true;
  } finally {
    await browser?.close();
    await harnessServer.close();
    await appServer.close();
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.writeFileSync(path.join(here, "k07-measurements.json"), `${JSON.stringify(k07, null, 2)}\n`);
    fs.writeFileSync(path.join(here, "k10-audit.json"), `${JSON.stringify(k10, null, 2)}\n`);
    fs.writeFileSync(path.join(here, "interaction-trace.json"), `${JSON.stringify(trace, null, 2)}\n`);
  }
}

run().catch((error) => {
  console.error(error);
  k07.error = error instanceof Error ? error.stack ?? error.message : String(error);
  fs.writeFileSync(path.join(here, "k07-measurements.json"), `${JSON.stringify(k07, null, 2)}\n`);
  process.exit(1);
});
