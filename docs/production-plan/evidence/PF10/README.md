# PF10 — Cache geometrii (tessellation / flatten separation from transform)

## Metadata
- Base commit: `06fa7d3` (ancestor `9bae229`)
- Scope: Separate local shape tessellation (`LocalVectorShape` / `VectorPath` curves) from node `Transform` (`Matrix2D`), bound the cache with LRU eviction, track hit/miss/tessellation/eviction counters, and wire into `lh-render`, `lh-adapter` (`ProjectionSession`), and `@layouthero/renderer`.

## Changes
1. [`benchmarks/native/render/src/cache.rs`](../../../../benchmarks/native/render/src/cache.rs):
   - Added `PathCommand` (`MoveTo`, `LineTo`, `QuadTo`, `CubicTo`, `Close`), `LocalVectorShape`, `TessellatedGeometry`, `GeometryCacheKey` (canonical local curve key omitting `Transform`), `GeometryCacheStats`, bounded LRU `GeometryCache` (`DEFAULT_GEOMETRY_CACHE_CAPACITY = 256`), `tessellate_local_shape`, `transform_contours`, and `contours_hit_test`.
2. [`benchmarks/native/render/src/lib.rs`](../../../../benchmarks/native/render/src/lib.rs):
   - Added `DisplayItem::Path`, extracted shared `draw_single_item`, added `draw_items_cached`, `rasterize_cached`, `redraw_regions_with_cache`, `item_bounds`, and `hit_test` support.
   - Added unit + negative tests (`pf10_hundred_translations_reuse_tessellation_and_control_point_edit_rebuilds_once`, `pf10_lru_eviction_negative_test_reproduces_byte_identical_raster`).
3. [`benchmarks/native/adapter/src/projection.rs`](../../../../benchmarks/native/adapter/src/projection.rs):
   - Added `geom_cache: GeometryCache` onto `ProjectionSession` (used in `rasterize_pending`, `patch`, and `rasterize_full`; cleared in `dispose()`), preserved inherited clip for `DisplayItem::Path` in `with_inherited_clip`, exposed `geometry_cache_stats()` and `invalidate_geometry_shape()`, and added `pf10_session_exposes_geometry_cache_and_clip_inheritance_preserves_paths`.
4. [`packages/renderer/src/geometryCache.ts`](../../../../packages/renderer/src/geometryCache.ts), [`geometryCache.test.ts`](../../../../packages/renderer/src/geometryCache.test.ts), [`index.ts`](../../../../packages/renderer/src/index.ts):
   - Added TypeScript bounded LRU `GeometryCache` using canonical local geometry key from `canonicalPathJson`, `flattenPath`, and `applyMatrix` from `precision.ts`.

## Verification Commands & Observed Outputs
1. Rust tests (`cargo test --locked -p lh-render -p lh-adapter --offline`):
   - `lh-adapter`: `32 passed; 0 failed` (`0.17s`), including `projection::tests::pf10_session_exposes_geometry_cache_and_clip_inheritance_preserves_paths`.
   - `lh-render`: `16 passed; 0 failed` (`0.05s`), including:
     - `pf07_pf08_tests::pf10_hundred_translations_reuse_tessellation_and_control_point_edit_rebuilds_once` (100 translations -> `tessellations == 1`, `hits == 99`, `misses == 1`; editing 1 control point -> `tessellations == 2`, raster matches uncached byte-for-byte).
     - `pf07_pf08_tests::pf10_lru_eviction_negative_test_reproduces_byte_identical_raster` (capacity 2 -> evicts LRU cleanly, re-draw at moved transform matches uncached RGBA byte-for-byte).
2. WASM build (`cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline && pnpm --filter web exec node scripts/copy-wasm.mjs`):
   - Produced `target/wasm32-unknown-unknown/release/lh_adapter.wasm` (`6770078` bytes).
3. TypeScript renderer tests (`pnpm --filter @layouthero/renderer exec vitest run src/geometryCache.test.ts`):
   - `1` file, `2/2` tests passed:
     - `100 translations reuse local curve tessellation and control point change rebuilds once`
     - `negative test: after LRU eviction, recomputed geometry matches uncached exactly`

## Limitations & Status
- `ProjectionSession` currently maps `NodeKind::{Rect, Ellipse, Text}` to `DisplayItem::{Rect, Ellipse, GlyphInk}`; `DisplayItem::Path` is wired through `Rasterizer`, clipping, culling/bounds, hit testing, and cached `rasterize_cached` / `redraw_regions_with_cache` ready for path nodes, while TypeScript `GeometryCache` backs `VectorPath` precision paths.
- Gate status: **DONE** (acceptance + negative tests passing).
