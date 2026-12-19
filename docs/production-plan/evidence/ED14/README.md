# ED14 — Podgląd pikselowy (M6-10, P2, Beta)

## Metadata

- Card: `ED14` (`docs/production-plan/v4/ED.md`, M6-10, priority `P2`, stage `Beta`)
- Base SHA: `9bae229` (parent commit `082962e`)
- Date: `2026-12-19`
- Verified against real Rust WASM renderer (`target/wasm32-unknown-unknown/release/lh_adapter.wasm`).

## Scope & Implementation Summary

1. **Pixel preview model (`apps/web/src/canvas/pixelPreview.ts`)**:
   - Defined `PixelPreviewScale = "off" | 1 | 2` and `PIXEL_GRID_MIN_ZOOM = 4` (active at zoom >= 400%, including 800%).
   - Added `buildPixelPreviewDocument(document, scale)` producing a non-canonical `2×` scaled projection copy (geometry, layout spacing/padding, min/max, radius/typography overrides, text font size, tokens) without mutating the canonical document.
   - Added `targetRasterSize` enforcing `MAX_RENDER_SURFACE = 4096`, `normalizeSceneBoxesFromRaster` keeping interaction/hit-testing in 1:1 world space at `2×`, `computePixelGridLines` (1 px step for `1×`, 0.5 world px step for `2×`), `isPixelPreviewSceneValid`, and `extractRgbaSlice`.

2. **Viewport integration & stale-raster invalidation (`apps/web/src/canvas/CanvasViewport.tsx`, `apps/web/src/canvas/canvas.css`)**:
   - Added toolbar control group `Podgląd pikselowy` (`Piksele: Wył`, `1×`, `2×` buttons with `aria-pressed`).
   - Added `pixelPreviewScale` to `SceneState` and gated `activeScene` via `isPixelPreviewSceneValid`, plus explicit `<canvas>` `clearRect` + `width=0` + `data-pixel-preview-state="invalidated"` whenever `!activeScene`.
   - Applied `image-rendering: pixelated` (`lh-canvas-bitmap--pixel`) and rendered crisp SVG pixel grid overlay (`.lh-canvas-pixel-grid`) when `zoom >= 4`.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all workspace packages)

pnpm --filter web exec vitest run src/canvas/pixelPreview.wasm.test.ts src/canvas/pixelPreview.test.tsx
# Test Files  2 passed (2)
# Tests      3 passed (3)
#   pixelPreview.wasm.test.ts: 1/1 (real lh_adapter.wasm thin-line RGBA slice 1x & 2x byte-for-byte vs decoded PNG)
#   pixelPreview.test.tsx: 2/2 (800% zoom pixel grid, 1x/2x raster sizing, immediate stale invalidation)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Thin line slice vs exported PNG at 800% (`Odbiór`) | Render 1 px hairline (`24×1`) at `1×` (`48×32` PNG) and `2×` (`96×64` PNG), decode PNG via `zlib.inflateSync`, compare RGBA slice (`extractRgbaSlice`) and verify 800% canvas grid (`zoom=8`) | Pixel preview `1×` and `2×` slices match decoded exported PNG byte-for-byte; `800%` viewport draws pixel grid | Verified in `pixelPreview.wasm.test.ts` and `pixelPreview.test.tsx` |
| Immediate stale raster invalidation (`Próba negatywna`) | Switch `pixelPreviewScale` (`1× -> 2×` and `2× -> 1×`) while new projection is pending/unavailable | Old `SceneState` is immediately rejected by `isPixelPreviewSceneValid`, canvas clears (`clearRect`, `width=0`, `data-pixel-preview-state="invalidated"`) | Verified in `pixelPreview.test.tsx` |

## Limitations & OPEN Gates

- Supports `off`, `1×`, and `2×` preview scales; `2×` refuses viewports whose scaled raster exceeds `MAX_RENDER_SURFACE = 4096` px with an explicit alert instead of downsampling.
- Exported asset rasterization in `drawImageLayers` (image nodes) draws asynchronously on top of `scene.rgba`; core shapes/text come directly from `renderer.projectShapes`.
