# M1-08 — Canvas, viewport and selection

The React workspace opens a stored document by its project ID. The project owns the command store and the IndexedDB save session across stage changes. The canvas receives a validated document and sends frame creation through preview and apply with the document revision. The browser uses the Rust WASM adapter. The canvas uses its own viewport transform for fit, pan and zoom. Hidden and locked ancestors are excluded from layer selection.

## Verification

- The isolated canvas scenario checks fit, zoom, hit-testing, access through the keyboard layer tree, and creation of a frame from a real WASM scene. See [chromium-report.json](chromium-report.json) and [chromium-canvas.png](chromium-canvas.png).
- The production-browser project scenario creates a blank project, navigates to Design, creates a frame via keyboard, waits for the saved status and reloads. The frame remains in the layer tree. The same scenario checks rename, recovery export and deletion. See [project-lifecycle.cjs](../M1-07/project-lifecycle.cjs).
- The web typecheck, 87 web tests and production build with the WASM asset passed after integration.

## Reproduction

```sh
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown
pnpm --filter web run lint && pnpm --filter web test && pnpm --filter web run build
node apps/web/scripts/chromium-canvas.mjs
node docs/production-plan/evidence/M1-07/project-lifecycle.cjs
```

Set `PLAYWRIGHT_PATH` and `CHROMIUM_PATH` as needed for a separate installation. The app reports an unavailable renderer if the Rust artifact is missing. Frame resize, property editing, text and shape tools, and richer command history belong to the following packages.
