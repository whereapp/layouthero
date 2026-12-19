#!/usr/bin/env node
/**
 * PF12 — K07 interaction budget benchmark (500 elements at 1440x900 in Chromium).
 *
 * Separately exercises `pan`, `zoom`, and `drag` over a real 500-node document
 * rendered with `lh_adapter.wasm` inside `<Design>` and records raw samples for:
 * - visibleFrameMs: input event dispatch -> next rAF after paint (p95 <= 16.7ms)
 * - drawMs: canvas draw (`putImageData`) time during frame updates (p95 <= 12ms)
 * - commandMs: `previewCanvasCommand` / `applyCanvasCommand` duration (p95 < 100ms)
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(webDir, "../..");
const require = createRequire(path.join(webDir, "package.json"));
const wasmPath = path.join(repoDir, "target/wasm32-unknown-unknown/release/lh_adapter.wasm");
const evidenceDir = path.join(repoDir, "docs/production-plan/evidence/PF12");
const reportPath = path.join(evidenceDir, "k07-chromium-report.json");
fs.mkdirSync(evidenceDir, { recursive: true });

function findPlaywright() {
  const local = path.join(repoDir, "node_modules/playwright/index.js");
  if (fs.existsSync(local)) return local;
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

function createGridDocumentJson(nodeCount = 500) {
  const cols = 25;
  const childCount = Math.max(1, nodeCount - 1);
  const childIds = [];
  const nodes = [];

  for (let i = 0; i < childCount; i += 1) {
    const id = `rect-${i}`;
    childIds.push(id);
    const col = i % cols;
    const row = Math.floor(i / cols);
    nodes.push({
      id,
      kind: "rect",
      name: `Item ${i + 1}`,
      parent_id: "canvas",
      children: [],
      visible: true,
      locked: false,
      geometry: {
        x: 20 + col * 56,
        y: 20 + row * 40,
        width: 48,
        height: 32,
        rotation: 0.0,
      },
      layout: "none",
      size_mode: ["fixed", "fixed"],
      min: [0.0, 0.0],
      max: [10000.0, 10000.0],
      paint: {
        solid: {
          r: 40 + ((i * 23) % 180),
          g: 70 + ((i * 41) % 160),
          b: 120 + ((i * 17) % 120),
          a: 255,
        },
      },
      asset_ref: null,
      component_ref: null,
      overrides: {},
      semantic_role: null,
    });
  }

  const rootNode = {
    id: "canvas",
    kind: "frame",
    name: "Canvas",
    parent_id: null,
    children: childIds,
    visible: true,
    locked: false,
    geometry: {
      x: 0.0,
      y: 0.0,
      width: 1460.0,
      height: 920.0,
      rotation: 0.0,
    },
    layout: "none",
    size_mode: ["fixed", "fixed"],
    min: [0.0, 0.0],
    max: [10000.0, 10000.0],
    paint: { solid: { r: 245, g: 246, b: 248, a: 255 } },
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
  };

  return JSON.stringify({
    manifest: {
      format_version: 1,
      document_id: `doc-pf12-${nodeCount}`,
      project_id: `proj-pf12-${nodeCount}`,
      title: `PF12 ${nodeCount} nodes`,
      created_at: "2026-12-19T00:00:00Z",
      updated_at: "2026-12-19T00:00:00Z",
      pages: [
        {
          id: "page-pf12",
          name: "Benchmark",
          nodes: [rootNode, ...nodes],
          ordered_root_ids: ["canvas"],
        },
      ],
      active_branch: null,
      revision: 1,
    },
    tokens: [],
    components: [],
  });
}

function startStaticServer(rootDir) {
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
  };
  const misses = [];
  const server = http.createServer((req, res) => {
    const reqPath = (req.url ?? "/").split("?")[0];
    const rel = reqPath === "/" ? "/index.html" : reqPath;
    const resolved = path.resolve(rootDir, `.${rel}`);
    if (!resolved.startsWith(rootDir)) {
      res.statusCode = 403;
      res.end("forbidden");
      return;
    }
    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      misses.push(reqPath);
      res.statusCode = 404;
      res.end("not found");
      return;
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
        url: `http://127.0.0.1:${address.port}/`,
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

  fs.writeFileSync(
    path.join(workDir, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <link rel="icon" href="data:," />
    <title>PF12 K07 Benchmark Harness</title>
  </head>
  <body>
    <div id="root"></div>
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
import ${JSON.stringify(path.join(webDir, "src/index.css"))};
import { applyCanvasCommand, previewCanvasCommand } from ${JSON.stringify(path.join(webDir, "src/canvas/connectCanvas.ts"))};
import { Design } from ${JSON.stringify(path.join(webDir, "src/routes/Design.tsx"))};

declare global {
  interface Window {
    __pf12Metrics: {
      drawMs: number[];
      commandMs: number[];
      reset: () => void;
    };
  }
}

const drawMs: number[] = [];
const commandMs: number[] = [];

const origPutImageData = CanvasRenderingContext2D.prototype.putImageData;
CanvasRenderingContext2D.prototype.putImageData = function (
  ...args: Parameters<CanvasRenderingContext2D["putImageData"]>
) {
  const t0 = performance.now();
  try {
    return origPutImageData.apply(this, args);
  } finally {
    drawMs.push(performance.now() - t0);
  }
};

window.__pf12Metrics = {
  drawMs,
  commandMs,
  reset: () => {
    drawMs.length = 0;
    commandMs.length = 0;
  },
};

function Harness({ fixtureText }: { fixtureText: string }) {
  const [session] = React.useState(() => new DocumentStore({ document: fromJson(fixtureText) }));
  const [doc, setDoc] = React.useState(() => session.getDocument());
  const pageId = doc.manifest.pages[0]?.id.value ?? "";

  return (
    <Design
      document={doc}
      pageId={pageId}
      onPreview={(batch) => {
        const t0 = performance.now();
        try {
          return previewCanvasCommand(session, batch);
        } finally {
          commandMs.push(performance.now() - t0);
        }
      }}
      onCommand={(batch) => {
        const t0 = performance.now();
        try {
          const result = applyCanvasCommand(session, batch);
          if (result.ok) setDoc(session.getDocument());
          return result;
        } finally {
          commandMs.push(performance.now() - t0);
        }
      }}
    />
  );
}

function Boot() {
  const [text, setText] = React.useState<string | null>(null);
  React.useEffect(() => {
    fetch("/pf12-doc.json").then((r) => r.text()).then(setText);
  }, []);
  if (!text) return <p>Loading benchmark fixture…</p>;
  return <Harness fixtureText={text} />;
}

createRoot(document.getElementById("root")!).render(<Boot />);
`,
  );

  await build({
    root: workDir,
    configFile: false,
    mode: "production",
    logLevel: "silent",
    plugins: [reactMod.default()],
    resolve: {
      alias: {
        react: path.join(webDir, "node_modules/react"),
        "react-dom/client": path.join(webDir, "node_modules/react-dom/client"),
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

function round(v, digits = 3) {
  return Number(v.toFixed(digits));
}

function summarize(values) {
  if (values.length === 0) {
    return { n: 0, min: 0, mean: 0, p50: 0, p95: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
  const sum = sorted.reduce((acc, x) => acc + x, 0);
  return {
    n: sorted.length,
    min: round(sorted[0]),
    mean: round(sum / sorted.length),
    p50: round(pct(0.5)),
    p95: round(pct(0.95)),
    max: round(sorted[sorted.length - 1]),
  };
}

function evaluateInteraction(name, visibleFrameSamples, drawSamples, commandSamples) {
  const vf = summarize(visibleFrameSamples);
  const dr = summarize(drawSamples);
  const cmd = summarize(commandSamples);
  const checks = {
    visibleFrame: { thresholdMs: 16.7, comparator: "<=", ...vf, status: vf.n > 0 && vf.p95 <= 16.7 ? "PASS" : "OPEN" },
    draw: { thresholdMs: 12.0, comparator: "<=", ...dr, status: dr.n > 0 && dr.p95 <= 12.0 ? "PASS" : "OPEN" },
    command: { thresholdMs: 100.0, comparator: "<", ...cmd, status: cmd.n > 0 && cmd.p95 < 100.0 ? "PASS" : "OPEN" },
  };
  const status =
    checks.visibleFrame.status === "PASS" &&
    checks.draw.status === "PASS" &&
    checks.command.status === "PASS"
      ? "PASS"
      : "OPEN";
  return { interaction: name, elementCount: 500, viewport: "1440x900", status, checks, raw: { visibleFrameMs: visibleFrameSamples.map((v) => round(v)), drawMs: drawSamples.map((v) => round(v)), commandMs: commandSamples.map((v) => round(v)) } };
}

async function nextPaintFrame(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const t0 = performance.now();
        requestAnimationFrame(() => {
          setTimeout(() => resolve(performance.now() - t0), 0);
        });
      }),
  );
}

async function run() {
  if (!fs.existsSync(wasmPath)) throw new Error(`missing wasm ${wasmPath}`);
  const executablePath = findChrome();
  const playwrightPath = findPlaywright();
  const playwrightMod = await import(pathToFileURL(playwrightPath).href);
  const playwright = playwrightMod.default ?? playwrightMod;
  const { chromium } = playwright;

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-pf12-"));
  const outDir = path.join(workDir, "dist");
  let server;
  let browser;
  try {
    await buildHarness(outDir);
    fs.copyFileSync(wasmPath, path.join(outDir, "lh_adapter.wasm"));
    fs.writeFileSync(path.join(outDir, "pf12-doc.json"), createGridDocumentJson(500));
    server = await startStaticServer(outDir);
    browser = await chromium.launch({ executablePath, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    await page.goto(server.url, { waitUntil: "networkidle" });
    await page.getByText("Renderer ready.").waitFor({ timeout: 30000 });

    const center = await page.evaluate(() => {
      const view = document.querySelector('[aria-label="Design canvas"]');
      if (!view) throw new Error("missing canvas");
      const r = view.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top };
    });

    // Helper: dispatch wheel inside browser to avoid Playwright mouse queuing skew, await next frame.
    const measureWheelSamples = async (count, ctrlKey, dxFn, dyFn) => {
      const samples = await page.evaluate(
        async ({ count, ctrlKey, center, dxs, dys }) => {
          const view = document.querySelector('[aria-label="Design canvas"]');
          if (!view) throw new Error("missing canvas");
          const frames = [];
          for (let i = 0; i < count; i += 1) {
            const t0 = performance.now();
            view.dispatchEvent(
              new WheelEvent("wheel", {
                bubbles: true,
                cancelable: true,
                clientX: center.x,
                clientY: center.y,
                deltaX: dxs[i],
                deltaY: dys[i],
                deltaMode: 0,
                ctrlKey,
              }),
            );
            await new Promise((resolve) =>
              requestAnimationFrame(() => setTimeout(resolve, 0)),
            );
            frames.push(performance.now() - t0);
          }
          return frames;
        },
        {
          count,
          ctrlKey,
          center,
          dxs: Array.from({ length: count }, (_, i) => dxFn(i)),
          dys: Array.from({ length: count }, (_, i) => dyFn(i)),
        },
      );
      return samples;
    };

    // 1. PAN (warmup 5 + 32 measured wheel pan gestures)
    await measureWheelSamples(5, false, () => 12, () => 8);
    await page.evaluate(() => window.__pf12Metrics.reset());
    const panFrames = await measureWheelSamples(
      32,
      false,
      (i) => (i % 2 === 0 ? 18 : -18),
      (i) => (i % 4 < 2 ? 10 : -10),
    );
    const panBuckets = await page.evaluate(() => ({
      drawMs: [...window.__pf12Metrics.drawMs],
      commandMs: [...window.__pf12Metrics.commandMs],
    }));

    // 2. ZOOM (warmup 5 + 32 measured ctrl+wheel zoom gestures)
    await measureWheelSamples(5, true, () => 0, (i) => (i % 2 === 0 ? -40 : 40));
    await page.evaluate(() => window.__pf12Metrics.reset());
    const zoomFrames = await measureWheelSamples(
      32,
      true,
      () => 0,
      (i) => (i % 2 === 0 ? -36 : 36),
    );
    const zoomBuckets = await page.evaluate(() => ({
      drawMs: [...window.__pf12Metrics.drawMs],
      commandMs: [...window.__pf12Metrics.commandMs],
    }));

    // 3. DRAG: select Item 1 from the layer tree, then drag its on-canvas bounds.
    await page.getByRole("treeitem", { name: /Item 1\b/ }).first().click();
    await page.locator(".lh-canvas-selection").waitFor({ timeout: 10000 });
    const viewBox = await page.locator('[aria-label="Design canvas"]').boundingBox();
    if (!viewBox) throw new Error("canvas has no box");
    const readLocal = () =>
      page.evaluate(() => {
        const view = document.querySelector('[aria-label="Design canvas"]');
        const box = document.querySelector(".lh-canvas-selection");
        if (!view || !box) throw new Error("missing canvas selection");
        const [wx, wy, ww, wh] = (box.getAttribute("data-selection-bounds") ?? "").split(",").map(Number);
        const [cx, cy, zoom] = (view.getAttribute("data-camera") ?? "0,0,1").split(",").map(Number);
        return {
          x: (wx + ww / 2 - cx) * zoom,
          y: (wy + wh / 2 - cy) * zoom,
          camera: view.getAttribute("data-camera"),
          bounds: box.getAttribute("data-selection-bounds"),
        };
      });
    let local = await readLocal();
    for (let step = 0; step < 50; step += 1) {
      const dx = local.x < 48 ? -80 : local.x > viewBox.width - 48 ? 80 : 0;
      const dy = local.y < 48 ? -80 : local.y > viewBox.height - 48 ? 80 : 0;
      if (dx === 0 && dy === 0) break;
      await page.mouse.move(viewBox.x + viewBox.width / 2, viewBox.y + viewBox.height / 2);
      await page.mouse.wheel(dx, dy);
      await nextPaintFrame(page);
      local = await readLocal();
    }
    const originX = viewBox.x + local.x;
    const originY = viewBox.y + local.y;
    await page.evaluate(() => window.__pf12Metrics.reset());
    await page.mouse.move(originX, originY);
    await page.mouse.down();
    const dragFrames = [];
    for (let i = 1; i <= 32; i += 1) {
      const t0 = performance.now();
      await page.mouse.move(originX + i * 4, originY);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0))),
      );
      dragFrames.push(performance.now() - t0);
    }
    const upStart = performance.now();
    await page.mouse.up();
    await nextPaintFrame(page);
    dragFrames.push(performance.now() - upStart);

    const dragBuckets = await page.evaluate(() => ({
      drawMs: [...window.__pf12Metrics.drawMs],
      commandMs: [...window.__pf12Metrics.commandMs],
    }));

    const cpuModel = os.cpus()[0]?.model ?? "unknown";
    const report = {
      schemaVersion: "1.0.0",
      card: "PF12",
      measuredAt: new Date().toISOString(),
      environment: {
        platform: `${os.platform()} ${os.release()} ${os.arch()}`,
        cpu: cpuModel,
        cores: os.cpus().length,
        totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
        nodeVersion: process.version,
        chromiumVersion: browser.version(),
        wasmBytes: fs.statSync(wasmPath).size,
      },
      thresholds: {
        visibleFrameP95Ms: 16.7,
        drawP95Ms: 12.0,
        commandP95Ms: 100.0,
      },
      interactions: {
        pan: evaluateInteraction("pan", panFrames, panBuckets.drawMs, panBuckets.commandMs),
        zoom: evaluateInteraction("zoom", zoomFrames, zoomBuckets.drawMs, zoomBuckets.commandMs),
        drag: evaluateInteraction("drag", dragFrames, dragBuckets.drawMs, dragBuckets.commandMs),
      },
    };
    report.overallStatus = Object.values(report.interactions).every((x) => x.status === "PASS")
      ? "PASS"
      : "OPEN";

    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
