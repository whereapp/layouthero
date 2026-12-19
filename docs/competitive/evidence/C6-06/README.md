# C6-06 — Professional precision extension (M6-10)

Status: implemented and tested in `packages/renderer`. No competitor UI is copied. No claim of Figma-level vector fidelity is made.

## Scope delivered

New modules exported from `packages/renderer/src/index.ts`:

- `packages/renderer/src/precision.ts` — advanced vector/text precision model:
  - Path model: `VectorPath`, `PathAnchor` (absolute `inHandle`/`outHandle`, `corner`/`smooth`), validation with explicit diagnostics.
  - Editing: `createPath`, `addAnchor`, `deleteAnchor`, `moveAnchor`, `moveHandle` (smooth handles stay collinear), `setAnchorType`, `openPath`, `closePath`, `insertAnchorOnSegment` (de Casteljau split keeps the cubic curve unchanged).
  - SVG path data round trip: `pathToSvgData` / `pathFromSvgData` for absolute `M/L/C/Z`; relative or unsupported commands produce `UNSUPPORTED_PATH_COMMAND` diagnostics.
  - Deterministic geometry and tolerance comparison: `nearlyEqual`, `pointsNearlyEqual`, `boundsNearlyEqual`, `pathNearlyEqual`, `maxPathDelta`, `canonicalPath`, `canonicalPathJson`, `flattenPath`, `pathBounds`.
  - Invertible affine transforms: `identityMatrix`, `translateMatrix`, `scaleMatrix`, `rotateMatrix`, `multiplyMatrix`, `invertMatrix`, `transformPath`, `transformBounds`.
  - Alignment/distribution: `alignBounds`, `distributeBounds` (spacing/centers), `alignPathAnchors`, `distributePathAnchors`.
  - Snapping: `snapPoint`, `snapBounds`, `snapPathAnchors`, `snapToPixel`, `snapToGrid` for grid, pixel and node/edge targets with priority, threshold, axis restriction and on/off toggle.
  - Constraints through transforms: `constraintFromSnap`, `resolveConstraintCoordinate`, `applySnapConstraints`, `transformConstrainedPoints`. Node constraints follow the transformed target; grid/pixel constraints stay in world coordinates and re-snap after move/scale/rotate.
  - Text precision: `alignTextInBox`, `snapTextBox` (integer-aligned text box edges).
- `packages/renderer/src/precisionBoolean.ts` — boolean ops `union`, `subtract`, `intersect`, `exclude` on closed polygonal paths with straight segments, plus `BOOLEAN_CAPABILITIES` declaring supported geometry. Unsupported input is rejected with explicit diagnostics: `BOOLEAN_UNSUPPORTED_CURVE`, `BOOLEAN_UNSUPPORTED_OPEN_PATH`, `BOOLEAN_UNSUPPORTED_SELF_INTERSECTION`, `BOOLEAN_UNSUPPORTED_DEGENERATE`, `BOOLEAN_UNSUPPORTED_OP`, `BOOLEAN_TOPOLOGY_INCOMPLETE`. Empty results emit `BOOLEAN_EMPTY_RESULT`. Nothing is silently dropped.

## Commands actually run

- `pnpm --filter @layouthero/renderer run test` → **4 test files, 43 tests passed**:
  - `src/precision.test.ts` (19 tests)
  - `src/precision.interaction.test.ts` (3 tests)
  - `src/renderer.test.ts` (15 tests)
  - `src/parity.test.ts` (6 tests)
- `pnpm --filter @layouthero/renderer run lint` → `tsc --noEmit` and browser `tsconfig.browser.json` check passed.

Note: before this change, the existing C1-04 extended parity test failed because `target/release/lh-adapter` was older than `lh_adapter.wasm`. The native binary was rebuilt with `cargo build --locked --release -p lh-adapter` (target artifacts only, no source edits) and all 6 parity tests then passed.

## Evidence files

- `geometry-report.json` — written by `src/precision.test.ts` from measured test metrics:
  - Fuzz transform inverses: 200 iterations, 200 restored within 1e-6, max abs delta `2.84e-13`.
  - Fuzz anchor move inverses: 200 iterations, 200 restored with canonical JSON identical, max abs delta `0`.
  - Boolean algebra fuzz: 40 iterations, 40 passed, max area error `0`, idempotence failures `0`.
  - Deterministic recompute: 45 runs, all identical.
  - Tolerance checks: 7, failures 0.
  - Pixel snapping checks: 8, failures 0.
  - Boolean unsupported-diagnostic checks: 5.
- `interaction-report.json` — written by `src/precision.interaction.test.ts` on this host (`node v22.23.5`, linux x64):
  - Real WASM renderer (`lh_adapter.wasm`) ran and projected a document with 3 rects + 1 text node.
  - Pointer drag, align top, distribute horizontal, pixel snap; 4 `UpdateNode` operations applied via `@layouthero/core` `DocumentStore`.
  - Re-projection: 16/16 checked edges integer-aligned, geometry differs by 0 within 0.5 CSS px tolerance.
  - Hit tests: 3/3 matched the projected moved boxes.
  - Undo/redo restored projected geometry with max delta 0 CSS px.
  - Native binary vs WASM on the snapped document: max geometry delta 0 CSS px, layout content hash matched, RGBA bytes identical.
  - Canvas-style RGBA row-major buffer checks: 6/6 passed (no browser DOM used).

## Explicit limits

- Core document model has no vector node kind, so vector paths and booleans live in the renderer precision model and are not persisted in document JSON; the WASM/native interaction test covers node/text-box geometry, not vector path rendering.
- Boolean ops support closed polygonal paths with straight segments only. Bezier curves, open paths, self-intersecting polygons and degenerate polygons are rejected with explicit diagnostics and return no result paths.
- SVG path import supports absolute `M/L/C/Z` only; relative commands and `Q/A/S/T` are diagnosed as unsupported.
- Snapping constraints are axis-aligned (x or y); rotated edge normals and constraint offsets along curved targets are not modeled.
- Anchor `type` metadata (`corner`/`smooth`) is not encoded in SVG path data; parsed paths default to `corner`.
- Text precision is box alignment and pixel snapping, not glyph shaping/kerning metrics (font rendering remains in the Rust engine).
- Interaction evidence ran in Node with the real WASM/native renderers and core command store. No browser UI test or web build was run, and no competitor UI was copied.
