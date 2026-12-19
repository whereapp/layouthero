#!/usr/bin/env node
/**
 * PF16 — Open/close 30x resource leak profile in Chromium with embedded image assets.
 *
 * Cycles `<Design>` open -> load project with PNG data-URL asset -> close/unmount 30 times,
 * recording JS heap (`Runtime.getHeapUsage`) and `assetLayers.imageCache` / WASM handles.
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
const evidenceDir = path.join(repoDir, "docs/production-plan/evidence/PF16");
const reportPath = path.join(evidenceDir, "leak-chromium-report.json");
fs.mkdirSync(evidenceDir, { recursive: true });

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

function startStaticServer(rootDir) {
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
  };
  const server = http.createServer((req, res) => {
    const reqPath = (req.url ?? "/").split("?")[0];
    const rel = reqPath === "/" ? "/index.html" : reqPath;
    const resolved = path.resolve(rootDir, `.${rel}`);
    if (!resolved.startsWith(rootDir) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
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
      const addr = server.address();
      if (!addr || typeof addr === "string") return reject(new Error("bind failed"));
      resolve({
        url: `http://127.0.0.1:${addr.port}/`,
        close: () => new Promise((done, fail) => server.close((e) => (e ? fail(e) : done()))),
      });
    });
  });
}

async function buildUiHarness(outDir) {
  const viteEntry = require.resolve("vite");
  const reactEntry = require.resolve("@vitejs/plugin-react");
  const { build } = await import(pathToFileURL(viteEntry).href);
  const reactMod = await import(pathToFileURL(reactEntry).href);
  const workDir = path.dirname(outDir);

  fs.writeFileSync(
    path.join(workDir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>PF16 Leak Harness</title></head><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>`,
  );

  fs.writeFileSync(
    path.join(workDir, "main.tsx"),
    `import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { DocumentStore, fromJson } from "@layouthero/core";
import ${JSON.stringify(path.join(webDir, "src/index.css"))};
import { applyCanvasCommand, previewCanvasCommand } from ${JSON.stringify(path.join(webDir, "src/canvas/connectCanvas.ts"))};
import { getAssetImageCacheStats } from ${JSON.stringify(path.join(webDir, "src/canvas/assetLayers.ts"))};
import { Design } from ${JSON.stringify(path.join(webDir, "src/routes/Design.tsx"))};

const PIXEL_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQz0AEwMhIAAxAAgUBr5cUAAAAAElFTkSuQmCC";

function makeDocJson(cycle: number) {
  return JSON.stringify({
    manifest: {
      format_version: 1,
      document_id: "doc-pf16-" + cycle,
      project_id: "proj-pf16-" + cycle,
      title: "Cycle " + cycle,
      created_at: "2026-12-19T00:00:00Z",
      updated_at: "2026-12-19T00:00:00Z",
      pages: [
        {
          id: "page-1",
          name: "Main",
          nodes: [
            {
              id: "canvas",
              kind: "frame",
              name: "Canvas",
              parent_id: null,
              children: ["img-1"],
              visible: true,
              locked: false,
              geometry: { x: 0, y: 0, width: 320, height: 240, rotation: 0 },
              layout: "none",
              size_mode: ["fixed", "fixed"],
              min: [0, 0],
              max: [10000, 10000],
              paint: { solid: { r: 245, g: 246, b: 248, a: 255 } },
              asset_ref: null,
              component_ref: null,
              overrides: {},
              semantic_role: null,
            },
            {
              id: "img-1",
              kind: "image",
              name: "Photo",
              parent_id: "canvas",
              children: [],
              visible: true,
              locked: false,
              geometry: { x: 20, y: 20, width: 120, height: 90, rotation: 0 },
              layout: "none",
              size_mode: ["fixed", "fixed"],
              min: [0, 0],
              max: [10000, 10000],
              paint: { solid: { r: 220, g: 220, b: 220, a: 255 } },
              asset_ref: "sha-" + cycle,
              component_ref: null,
              overrides: {},
              semantic_role: null,
            },
          ],
        },
      ],
    },
    tokens: [],
    components: [],
    revision: 1,
  });
}

let activeRoot: Root | null = null;
const container = document.getElementById("root")!;

declare global {
  interface Window {
    __pf16: {
      openCycle: (cycle: number) => void;
      closeCycle: () => void;
      cacheStats: () => ReturnType<typeof getAssetImageCacheStats>;
    };
  }
}

window.__pf16 = {
  openCycle: (cycle: number) => {
    const store = new DocumentStore({ document: fromJson(makeDocJson(cycle)) });
    const doc = store.getDocument();
    const pageId = doc.manifest.pages[0]!.id.value;
    const assetUrls = { ["sha-" + cycle]: PIXEL_PNG };
    activeRoot = createRoot(container);
    activeRoot.render(
      <Design
        document={doc}
        pageId={pageId}
        assetUrls={assetUrls}
        onPreview={(batch) => previewCanvasCommand(store, batch)}
        onCommand={(batch) => applyCanvasCommand(store, batch)}
      />,
    );
  },
  closeCycle: () => {
    activeRoot?.unmount();
    activeRoot = null;
  },
  cacheStats: () => getAssetImageCacheStats(),
};
`,
  );

  await build({
    root: workDir,
    mode: "production",
    logLevel: "silent",
    plugins: [reactMod.default()],
    resolve: {
      alias: {
        "@layouthero/core": path.join(repoDir, "packages/core/src/index.ts"),
        "@layouthero/renderer": path.join(repoDir, "packages/renderer/src/index.ts"),
      },
    },
    build: { outDir, emptyOutDir: true, minify: false, target: "es2023" },
  });
}

async function run() {
  if (!fs.existsSync(wasmPath)) throw new Error(`missing wasm ${wasmPath}`);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "layouthero-pf16-"));
  const outDir = path.join(workDir, "dist");
  let server;
  let browser;
  try {
    await buildUiHarness(uiDirOr(outDir));
    fs.copyFileSync(wasmPath, path.join(outDir, "lh_adapter.wasm"));
    server = await startStaticServer(outDir);
    const playwrightMod = await import(pathToFileURL(findPlaywright()).href);
    const { chromium } = playwrightMod.default ?? playwrightMod;
    browser = await chromium.launch({
      executablePath: findChrome(),
      headless: true,
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(server.url, { waitUntil: "domcontentloaded" });

    const snapshots = [];
    for (let cycle = 1; cycle <= 30; cycle += 1) {
      await page.evaluate((c) => window.__pf16.openCycle(c), cycle);
      await page.getByText("Renderer ready.").waitFor({ timeout: 20_000 });
      await page.evaluate(() => window.__pf16.closeCycle());
      await cdp.send("HeapProfiler.collectGarbage");
      const heap = await cdp.send("Runtime.getHeapUsage");
      const cacheStats = await page.evaluate(() => window.__pf16.cacheStats());
      snapshots.push({
        cycle,
        heapUsedBytes: heap.usedSize,
        heapTotalBytes: heap.totalSize,
        handles: {
          "assetLayers.imageCache.entries": cacheStats.entries,
          "assetLayers.imageCache.activeRefs": cacheStats.activeRefs,
        },
      });
    }

    const report = {
      schemaVersion: "1.0.0",
      card: "PF16",
      cycles: 30,
      chromiumVersion: browser.version(),
      snapshots,
    };
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

function uiDirOr(p) {
  return p;
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
