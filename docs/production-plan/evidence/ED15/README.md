# ED15 — Widok konturów (M6-10, P1, Beta)

## Metadata

- Card: `ED15` (`docs/production-plan/v4/ED.md`, M6-10, priority `P1`, stage `Beta`)
- Base SHA: `9bae229` (parent commit `543efa9`)
- Date: `2026-12-19`
- Reused module: ED11 deep-select stack (`apps/web/src/canvas/deepSelect.ts`) and selection guards (`apps/web/src/canvas/selection.ts`).

## Scope & Implementation Summary

1. **Outline wireframe & stroke hit-testing (`apps/web/src/canvas/outline.ts`)**:
   - Added `collectOutlineShapes(page, sceneNodes)` walking `ordered_root_ids` recursively in paint order while strictly skipping hidden layers (`visible === false`) and descendants of hidden ancestors.
   - Added `buildOutlineSceneNodes(page, sceneNodes)` marking only effectively visible nodes `painted: true` for hit-testing in outline mode while keeping hidden nodes strictly non-painted / non-selectable.
   - Added `isPointNearOutlineStroke` and `pickOutlineStrokeHit` so clicking an occluded layer's unfilled outline stroke picks it directly even underneath covering layers' transparent interiors, while leaving ED11 `Alt+click` / double-click `deepHitStack` functional.

2. **Viewport integration & export isolation (`apps/web/src/canvas/CanvasViewport.tsx`, `apps/web/src/canvas/canvas.css`)**:
   - Added pure view-only `outlineMode` state, toolbar button `Kontury: Wył` / `Kontury: Wł` (`aria-pressed`), and `Shift+O` shortcut (`aria-keyshortcuts="Shift+O"`).
   - Hid raster fills (`visibility: hidden` on `<canvas>` and suppressed `.lh-canvas-missing-asset` cards) when `outlineMode` is ON and rendered an unfilled SVG wireframe overlay (`.lh-canvas-outline-layer` with `fill="none"`).
   - Preserved `selection` unchanged when toggling back to full view; zero document mutations ensure outline mode cannot leak into `@layouthero/export` or project JSON.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all workspace packages)

pnpm --filter web exec vitest run src/canvas/outline.test.tsx src/canvas/editing.ui.test.tsx src/canvas/canvas.test.tsx
# Test Files  3 passed (3)
# Tests      66 passed (66)  (outline.test.tsx 2/2, editing.ui.test.tsx 9/9, canvas.test.tsx 55/55)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Select occluded layer + preserve selection on return (`Odbiór`) | Cover `(40,40,60,40)` with opaque `(0,0,200,200)` on top; enable `Kontury: Wł`, click occluded outline `(40,60)`, return via `Shift+O` to full view | Occluded layer is selected in outline mode and remains selected when returning to full view | Verified in `outline.test.tsx` (`ED15 outline view`) |
| Hidden layers & export isolation (`Próba negatywna`) | Scene contains hidden layer and visible child inside hidden group; inspect SVG overlay, `Alt+click` hidden coords, compare `exportHtml`/`exportReact`/`toJson` | Hidden nodes absent from `.lh-canvas-outline-layer`, unselectable, and exports are byte-identical | Verified in `outline.test.tsx` (`ED15 outline view`) |

## Limitations & OPEN Gates

- Outline mode renders geometric bounding shapes (`rect`, `ellipse`, `frame`, `group`, `text`, `image`, `instance`) using box bounds + corner radius + rotation; individual custom Bézier vector path curves are rendered in wireframe only when shape geometry is present.
- Selection cycling through interior fills (away from borders) uses ED11 `Alt+click` / double-click `deepHitStack`.
