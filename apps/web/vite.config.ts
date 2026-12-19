import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const webDir = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.resolve(
  webDir,
  "../../target/wasm32-unknown-unknown/release/lh_adapter.wasm",
);
const swTemplatePath = path.resolve(webDir, "sw/sw-template.js");

function rustWasmPlugin(): Plugin {
  return {
    name: "layouthero-rust-wasm",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0];
        if (url !== "/lh_adapter.wasm") {
          next();
          return;
        }
        if (!fs.existsSync(wasmPath)) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("missing lh_adapter.wasm");
          return;
        }
        res.setHeader("Content-Type", "application/wasm");
        fs.createReadStream(wasmPath).pipe(res);
      });
    },
    generateBundle() {
      if (!fs.existsSync(wasmPath)) {
        this.warn(
          `Missing ${wasmPath}. The canvas reports that the Rust WASM artifact is unavailable until it is built.`,
        );
        return;
      }
      this.emitFile({
        type: "asset",
        fileName: "lh_adapter.wasm",
        source: fs.readFileSync(wasmPath),
      });
    },
  };
}

function sha256(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

const HTML_VERSION_PLACEHOLDER = "000000000000";

/**
 * RS14/RS15: emits a versioned service worker whose precache set is the whole
 * build (shell HTML, hashed JS/CSS, WASM and public files). Version is derived
 * from the content of the full set so A and B never share a cache.
 */
function offlineServiceWorkerPlugin(): Plugin {
  return {
    name: "layouthero-offline-service-worker",
    apply: "build",
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(webDir, "dist");
      const buildTag = process.env.LH_BUILD_TAG?.trim();
      if (buildTag) {
        // Evidence builds (RS15) use a tag to produce a genuinely different JS payload.
        const tagJs = (dir: string): void => {
          for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, item.name);
            if (item.isDirectory()) tagJs(full);
            else if (item.name.endsWith(".js") && item.name !== "sw.js") {
              fs.appendFileSync(full, `\n/* LH_BUILD_TAG:${buildTag} */\n`);
            }
          }
        };
        tagJs(outDir);
      }
      const entries: { url: string; digest: string }[] = [];
      const walk = (dir: string): void => {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, item.name);
          if (item.isDirectory()) walk(full);
          else {
            const relative = path.relative(outDir, full).split(path.sep).join("/");
            if (relative === "sw.js") continue;
            entries.push({
              url: `/${relative}`,
              digest: sha256(fs.readFileSync(full)),
            });
          }
        }
      };
      walk(outDir);
      const precache = entries.sort((a, b) => a.url.localeCompare(b.url));
      if (!precache.some((entry) => entry.url === "/lh_adapter.wasm")) {
        this.warn("Offline precache does not include /lh_adapter.wasm (missing WASM artifact).");
      }
      const indexFile = path.join(outDir, "index.html");
      if (!fs.existsSync(indexFile)) {
        this.warn("Offline service worker skipped: missing index.html in build output.");
        return;
      }
      // Version covers the full asset set including the generated index.html.
      const html = fs.readFileSync(indexFile, "utf8");
      const versionSource = HTML_VERSION_PLACEHOLDER;
      const patchedForVersion = html.replace(
        /<meta name="lh-app-version" content="[^"]*" \/>/,
        `<meta name="lh-app-version" content="${versionSource}" />`,
      );
      const withPlaceholder = precache.map((entry) =>
        entry.url === "/index.html"
          ? { url: entry.url, digest: sha256(patchedForVersion) }
          : entry,
      );
      const version = sha256(JSON.stringify(withPlaceholder)).slice(0, 12);
      const finalHtml = html.replace(
        /<meta name="lh-app-version" content="[^"]*" \/>/,
        `<meta name="lh-app-version" content="${version}" />`,
      );
      fs.writeFileSync(indexFile, finalHtml);
      const finalPrecache = precache.map((entry) =>
        entry.url === "/index.html"
          ? { url: entry.url, digest: sha256(finalHtml) }
          : entry,
      );
      const template = fs.readFileSync(swTemplatePath, "utf8");
      const source = template
        .replace("__LH_VERSION__", version)
        .replace("__LH_PRECACHE__", JSON.stringify(finalPrecache));
      fs.writeFileSync(path.join(outDir, "sw.js"), source);
      console.log(
        `offline service worker: version ${version}, ${finalPrecache.length} precached files`,
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), rustWasmPlugin(), offlineServiceWorkerPlugin()],
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
    exclude: ["**/src/test/headless-render.test.ts"],
  },
});
