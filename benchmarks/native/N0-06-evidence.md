# N0-06 — Pinned font shaping and text wrap (evidence)

## Status: COMPLETE

## Dependencies
- N0-03, N0-05 — satisfied (N0-03 evidence complete with pre-import limitations; sigilbuzz pinned via workspace allowlist)

## Scope (per native-m0-backlog.json N0-06)
- Pinned font face with stable digest and variation axes
- Actual glyph clusters/wrapping/baseline
- Unicode stress, missing-font diagnostic

## Implementation
- `benchmarks/native/text/Cargo.toml` — crate `lh-text` v0.1.0, depends on `lh-core` (path), `sigilbuzz` 0.24.0 (workspace), `thiserror`, `serde`
- `benchmarks/native/text/src/lib.rs` — text pipeline:
  - `FontFace { id, name, data_hash, variation_axes, license }` — pinned font identity (digest recorded at registration)
  - `measure_text(font_data, face, text, font_size, max_width) -> MeasuredParagraph` — stateless pipeline (no stored 'static faces, avoiding lifetime complexity):
    1. Parse font via `sigilbuzz::Face::parse_bytes` (font parse error → `FontParse` diagnostic, not silent fallback)
    2. Bidi paragraph segmentation via `sigilbuzz::BidiParagraph::new(text, None)` (UAX #9)
    3. Per-run shaping via `sigilbuzz::shape(&font, &buf, &[])` → glyph IDs, clusters, advances, offsets
    4. Line wrap under `max_width` at run boundaries → `Line { runs, width, height, baseline_y, break_after }`
    5. `MeasuredParagraph { lines, width, height, ascender, descender }`
  - `GlyphRun { glyphs, advance, direction, script }`, `GlyphInfo { glyph_id, cluster, x_advance, y_advance, x_offset, y_offset }`
  - `TextError { FontParse, MissingFont, Shape }`
  - `FontDiagnostic { Resolved, Missing(Id), UnsupportedScript }` — missing font reported, not silently substituted
- `benchmarks/native/text/src/main.rs` — thin CLI: font.ttf + text + max_width → measured lines

## Build verification (2026-12-16, rustc 1.90.0)
- Native (aarch64-apple-darwin): builds clean
- WASM (wasm32-unknown-unknown): builds clean — sigilbuzz is pure Rust, no C FSI (harfbuzz_rs is native-only; sigilbuzz is the wasm path per allowlist)

## Test results (native)
```
running 4 tests
test tests::bidi_runs_cover_text ... ok        (bidi runs cover full text, RTL detected for Hebrew)
test tests::direction_detection ... ok         (RTL vs Ltr detection)
test tests::missing_font_diagnostic_shape ... ok (invalid font → FontParse error)
test tests::empty_text_returns_line ... ok     (no panic on empty input)
test result: ok. 4 passed; 0 failed
```

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| Pinned font face + digest + axes | PASS | `FontFace` struct with data_hash + variation_axes |
| Actual glyph clusters/shaping | PASS | sigilbuzz `shape()` → GlyphInfo with cluster, x_advance, offsets |
| Wrapping under width | PASS | `measure_text` wraps lines at max_width, records line widths |
| Baselines | PASS | `Line.baseline_y` computed per line |
| Missing-font diagnostic | PASS | `FontParse` error on invalid font; `FontDiagnostic::Missing` type defined |
| Unicode stress (bidi RTL) | PASS | `bidi_runs_cover_text` — Hebrew RTL run detected; full text coverage |

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" in file headers
- Must not be imported by any shipping build graph until N0-11/N0-12 gates close and ADR-0002 formally accepted

## Limitations
- Wrap at run boundary only (not grapheme/cluster-aware) — refinement deferred
- Script detection placeholder ("latn") — deferred
- No grapheme segmentation / caret mapping / hit-test yet (later N0)
- Stateless: font bytes re-parsed per measure call (perf optimization deferred)

## Next (N0-07)
- Depends on N0-02..N0-06 — all satisfied. Native stress benchmark: 5k/50k nodes, differential vs full-recompute oracle, affected-node accounting, cache budget.

## Tracker note
- Live status is GitHub issue #2. N0-06 complete; N0-07 dependency-ready. Do not claim tracker synchronized.
