# ED16 — Siatki układu (M2-01, P1, Alfa)

## Metadata

- Card: `ED16` (`docs/production-plan/v4/ED.md`, M2-01, priority `P1`, stage `Alfa`)
- Base SHA: `9bae229` (parent commit `ec0176e`)
- Date: `2026-12-19`
- Schema compatibility: `FORMAT_VERSION = 1` preserved cleanly (`Node.layout_grids` is optional; legacy v0 migration tested alongside `migrateWithBackup`).

## Scope & Implementation Summary

1. **Per-frame column layout grid schema & command support (`packages/core/src/index.ts`, `packages/core/src/commands.ts`)**:
   - Added `FrameLayoutGrid` (`id`, `kind: "columns"`, `count`, `margin`, `gutter`, `visible`) and optional `Node.layout_grids` (`MAX_FRAME_LAYOUT_GRIDS = 16`, `MAX_LAYOUT_GRID_COLUMNS = 64`).
   - Added `computeColumnGridMetrics(frameWidth, grid)` computing `innerWidth = frameWidth - 2 * margin` and `columnWidth = (innerWidth - (count - 1) * gutter) / count`, reporting negative or non-positive widths cleanly.
   - Validated in `validateNodeStructure` (`validateFrameLayoutGrids`, restricting grids strictly to `frame` nodes with unique IDs and non-negative finite `margin`/`gutter`) and round-tripped in `wireNode` / `readRustNode`.
   - Added `layout_grids` support to `NodePatch`, `isUnlockOnlyPatch`, and `applyNodePatchFields` as single undoable `UpdateNode` commands.

2. **Web validation, geometry helpers, viewport overlay & inspector (`apps/web/src/canvas/`)**:
   - Added [`layoutGrid.ts`](../../../../apps/web/src/canvas/layoutGrid.ts) (`validateLayoutGridForFrame`, `computeFrameColumnTracks`, `collectVisibleLayoutGrids`, `nextLayoutGridId`) and pre-save validation inside [`nodeCommand.ts`](../../../../apps/web/src/canvas/nodeCommand.ts) (`updateNodeCommand`).
   - Stripped editor-only `layout_grids` metadata from `renderDocument` in [`CanvasViewport.tsx`](../../../../apps/web/src/canvas/CanvasViewport.tsx) before Rust WASM `projectShapes`, rendering translucent dashed `.lh-canvas-layout-grid-col` guides only on the editor canvas overlay (completely outside print/HTML/React export content).
   - Added Frame-only `Siatki układu` section in [`InspectorPanel.tsx`](../../../../apps/web/src/canvas/InspectorPanel.tsx) showing live `Podgląd szerokości`, `Zapisz siatkę układu`, visibility toggle, remove, and pre-save `role="alert"` rejection without calling `onCommand` when `columnWidth <= 0`.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all 16 checked workspace projects)

pnpm --filter @layouthero/core test
# Test Files  12 passed (12)
# Tests      153 passed (153)  (includes ed16.test.ts 2/2)

pnpm --filter @layouthero/export test
# Test Files  2 passed (2)
# Tests      15 passed (15)

pnpm --filter web exec vitest run src/canvas/layoutGrid.test.tsx src/canvas/canvas.test.tsx
# Test Files  2 passed (2)
# Tests      57 passed (57)  (layoutGrid.test.tsx 2/2, canvas.test.tsx 55/55)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Column geometry & `1200/60/12/12` (`Odbiór`) | Frame width `1200`, margin `60`, `12` columns, gutter `12` (`11` gaps of `12`) | `columnWidth = (1200 - 120 - 132) / 12 = 79 px`; `12` column guide boxes rendered and outside HTML/React exports | Verified in `ed16.test.ts` and `layoutGrid.test.tsx` (`79 px`, 12 guides, byte-identical exports) |
| Negative column width pre-save guard (`Próba negatywna`) | Set margin `700` on `1200 px` frame (`columnWidth = -27.67 px`) and click `Zapisz siatkę układu`; also call `updateNodeCommand` on `200 px` frame with `60` margin | Pre-save error displayed (`role="alert"`) and `updateNodeCommand` returns `{ ok: false }` before dispatching any command | Verified in `layoutGrid.test.tsx` (`onCommandSpy` stay at `1`, `badCmd.ok === false`, undo restores clean state) |
| Non-frame rejection & serialization | Attach `layout_grids` to `rect` child node; `toJson`/`fromJson` + `migrateWithBackup` v0 | Rejected cleanly on non-frame; persists and round-trips on `frame` | Verified in `ed16.test.ts` |

## Limitations & OPEN Gates

- Only column layout grids (`kind: "columns"`) are implemented in `ED16`; row grids and uniform square grids remain future extensions.
- Layout grids are visual guides rendered inside the editor canvas overlay; drag-snapping directly to layout column edges is not enabled in this card.
