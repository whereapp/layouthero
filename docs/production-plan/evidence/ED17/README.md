# ED17 — Siatka linii bazowych (M2-03, P1, Alfa)

## Metadata

- Card: `ED17` (`docs/production-plan/v4/ED.md`, M2-03, priority `P1`, stage `Alfa`)
- Dependency: `ED16` (`15a21bd`)
- Base SHA: `9bae229` (parent commit `15a21bd`)
- Date: `2026-12-19`
- Schema compatibility: `FORMAT_VERSION = 1` preserved cleanly (`Node.baseline_grid` is optional on frames).

## Scope & Implementation Summary

1. **Per-frame baseline grid schema, token validation & commands (`packages/core/src/`)**:
   - [`index.ts`](../../../../packages/core/src/index.ts): Added `BaselineGrid` (`offset`, `step`, `visible`, `typography_token_id?`) and optional `Node.baseline_grid`, validated in `validateBaselineGrid` (frame-only, non-negative finite `offset`, positive finite `step`, boolean `visible`, valid optional `typography_token_id`), and round-tripped in `wireNode` / `readRustNode`.
   - [`tokens.ts`](../../../../packages/core/src/tokens.ts): Extended `validateTokensAndBindings` and `tokenUsage` so `baseline_grid.typography_token_id` enforces referential integrity and `typography` token kind, preventing `DeleteToken` while referenced.
   - [`commands.ts`](../../../../packages/core/src/commands.ts): Added `baseline_grid?: BaselineGrid | null` to `NodePatch`, `isUnlockOnlyPatch`, and `applyNodePatchFields` for atomic single-command apply/remove and undo/redo.

2. **Baseline measurement engine, fallback font indicator, viewport guides & inspector (`apps/web/src/canvas/`)**:
   - [`baselineGrid.ts`](../../../../apps/web/src/canvas/baselineGrid.ts): Added `isRegisteredRendererFont` (bundled `"Inter"` / `PINNED_FONT_ID`), `validateBaselineGridForFrame`, `computeFrameBaselinePositions`, `evaluateBaselineFontStatus` (flags missing/non-bundled fonts with `pomiar zastępczy`), and `collectVisibleBaselineGrids`.
   - [`nodeCommand.ts`](../../../../apps/web/src/canvas/nodeCommand.ts): Pre-validated `patch.baseline_grid` in `updateNodeCommand`.
   - [`CanvasViewport.tsx`](../../../../apps/web/src/canvas/CanvasViewport.tsx) & [`canvas.css`](../../../../apps/web/src/canvas/canvas.css): Stripped editor-only `baseline_grid` from `renderDocument` before Rust WASM `projectShapes`, and rendered zoomed `.lh-canvas-baseline-line` overlays (`data-baseline-local-y`, `data-baseline-screen-y`, `data-baseline-fallback`, `.lh-canvas-baseline-line--fallback`) completely outside HTML/CSS & React exports.
   - [`InspectorPanel.tsx`](../../../../apps/web/src/canvas/InspectorPanel.tsx): Added Frame-only `Siatka linii bazowych` section with `Punkt początkowy (px)`, `Krok linii bazowych (px)`, `Styl tekstu dla linii bazowych` token selector, `Pokaż linie bazowe`, live `Prowadnice` preview (`4, 12, 20...`), `Zastosuj linie bazowe` / `Usuń linie bazowe`, and `role="alert"` (`data-testid="baseline-fallback-indicator"`) displaying `Pomiar zastępczy` when the linked typography token references an unavailable font.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all 16 checked workspace projects)

pnpm --filter @layouthero/core test
# Test Files  13 passed (13)
# Tests      155 passed (155)  (includes ed17.test.ts 2/2)

pnpm --filter @layouthero/export test
# Test Files  2 passed (2)
# Tests      15 passed (15)

pnpm --filter web exec vitest run src/canvas/baselineGrid.test.tsx src/canvas/canvas.test.tsx
# Test Files  2 passed (2)
# Tests      57 passed (57)  (baselineGrid.test.tsx 2/2, canvas.test.tsx 55/55)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Offset `4`, step `8` after zoom change (`Odbiór`) | Configure `offset=4`, `step=8`, link `tok-inter` (`Inter`), click `Zastosuj linie bazowe`, zoom in twice (`Zoom in` -> zoom `1.5625`) | Guide lines remain at frame heights `4, 12, 20` px with proportionally scaled screen Y coordinates (`deltaY` constant) and clean exports | Verified in `baselineGrid.test.tsx` (`data-baseline-local-y="4"/"12"/"20"`, `data-baseline-zoom="1.5625"`, byte-identical HTML/React export) |
| Missing/non-bundled font fallback (`Próba negatywna`) | Link `tok-missing-font` (`MissingCustomSerif`) or unresolved token ID | Marked as `Pomiar zastępczy` in inspector alert and `data-baseline-fallback="true"` dashed overlay; `Undo` restores | Verified in `baselineGrid.test.tsx`, `ed17.test.ts` |

## Limitations & OPEN Gates

- Only the pinned bundled font (`Inter` / `inter-regular-4.0`) is registered in the CPU renderer; any other font family on a linked `typography` token triggers the explicit `Pomiar zastępczy` status rather than loading system fonts.
- Baseline guides render visually across zoomed canvas frames; dragging text layers directly to baseline Y coordinates is not added in this card.
