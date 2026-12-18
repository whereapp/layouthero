# M1-09 — Ellipse, Text, and Inspector Integration

Integration of the M1-09 shape projection profile (`projectShapes`), ellipse and text `CreateNode` tools, `UpdateNode.text` content and font-size editing in `InspectorPanel`, IME composition handling, and keyboard shortcut isolation.

## Verification

- Regular route browser smoke (`docs/production-plan/evidence/M1-09/browser-smoke.mjs`):
  - Serves production `apps/web/dist` with real `lh_adapter.wasm`.
  - Navigates `/projects` -> `/projects/new` -> `/p/:projectId/design/:pageId`.
  - Creates an ellipse (`Elipsa (O)` + pointer drag) and verifies painted pixels via `projectShapes`.
  - Creates a text node (`Text (T)` + `Enter`, initialized with empty `characters` and `PINNED_FONT_ID = "inter-regular-4.0"`).
  - Renames the layer (`Nazwa` = `"Nagłówek"`) independently from text characters (`Treść tekstu`).
  - Tests keyboard isolation inside `Treść tekstu`, IME composition (`Input.imeSetComposition` / `Input.insertText` without mid-composition commit), single commit on `Enter` + `blur` (no double save), `font_size` update (`32`), autosave (`Zapisano lokalnie`), reload, and reopen from `/projects`.
  - Outputs: [chromium-smoke-report.json](chromium-smoke-report.json) and [chromium-design.png](chromium-design.png).
- Unit, integration, IME, keyboard isolation, and WASM tests:
  - `apps/web/src/canvas/canvas.test.tsx`
  - `apps/web/src/canvas/canvas.wasm.test.ts`

## Reproduction

```sh
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown
pnpm run typecheck && pnpm test && pnpm run build
node docs/production-plan/evidence/M1-09/browser-smoke.mjs
```
