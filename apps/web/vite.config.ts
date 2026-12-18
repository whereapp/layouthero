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

export default defineConfig({
  plugins: [react(), rustWasmPlugin()],
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
    exclude: ["**/src/test/headless-render.test.ts"],
  },
});
