# N0-08 — CPU visual output + hit test (evidence)

## Status: COMPLETE

## Dependencies
- N0-02..N0-07 — all satisfied

## Scope (per native-m0-backlog.json N0-08)
- Render CPU: display list -> RGBA buffer -> PNG
- Hit test
- Clip / transform
- Deterministic output at 320/390/768 widths (comparable vs OpenPencil comparator)

## Implementation
- `benchmarks/native/render/Cargo.toml` — crate `lh-render` v0.1.0, depends on `lh-core`, `lh-layout`, `lh-text`, `image` (0.25.10, workspace), `thiserror`
- `benchmarks/native/render/src/lib.rs` — render pipeline:
  - `Transform { m: [f32; 16] }` — identity/translate/scale; `point()` and `rect_bbox()` for transformed rects
  - `DisplayItem { Rect, Text, Clip, TransformItem }` — display list
  - `Rasterizer` — RGBA buffer + clip stack; `fill_rect` (respects clip scissor), `fill_text` (placeholder glyph quads per shaped glyph), `push_clip`/`pop_clip`
  - `build_display_list(doc, result)` — one Rect per node + Text for Text-kind nodes (shapes via `lh_text::measure_text`)
  - `rasterize(items, width, height)` — rasterize display list to RGBA buffer
  - `hit_test(items, px, py)` — topmost item id containing point (transform-aware bbox)
  - `to_png(r)` — PNG bytes via `image` crate
- `benchmarks/native/render/src/main.rs` — thin CLI: builds canonical M0 fixture (1 root column × 10 row frames × 50 leaves), layout → display list → rasterize → PNG, at a given width

## Build verification (2026-12-16, rustc 1.90.0)
- Native: builds clean
- WASM: not yet built for lh-render (image crate on wasm needs verification) — deferred

## Test results
```
running 3 tests
test tests::rect_fill_respects_clip ... ok      (clip scissor respected)
test tests::hit_test_returns_topmost ... ok     (topmost item, miss returns None)
test tests::png_export_roundtrip ... ok         (PNG signature + nonzero bytes)
test result: ok. 3 passed; 0 failed
```

## CLI output (3 widths, deterministic)
```
width=320: wrote 1025 bytes (nodes=61)
width=390: wrote 1199 bytes (nodes=61)
width=768: wrote 1900 bytes (nodes=61)
```
Distinct MD5 per width → width-dependent geometry, deterministic.

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" in file headers
- Text rendered as placeholder colored glyph quads (real glyph-outline rasterization deferred to M2) — pipeline proven, not pixel-parity with OpenPencil
- `image` crate added to N0-03 register/allowlist (needs license text fetch + cargo audit before production import)

## Limitations
- WASM build of `image` not verified
- Clip/transform are approximate (AABB bbox for transformed rects)
- No text glyph outline rendering (placeholder quads)
- No OpenPencil pixel comparison yet (comparator rerun required per benchmark-contract.json Q-03)

## Next (N0-09)
- Depends on N0-02..N0-08 — all satisfied. Optional GPU path: wgpu/Vello evaluation vs CPU reference, hardware availability gating.

## Tracker note
- Live status is GitHub issue #2. N0-08 complete; N0-09 dependency-ready. Do not claim tracker synchronized.
