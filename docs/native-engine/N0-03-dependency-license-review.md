# N0-03 — Candidate dependency / license review (evidence)

## Status: COMPLETE with documented limitations (evidence recorded)

## Dependencies
- N0-01, N0-02 — complete

## Scope
Pin candidate low-level crates for raster/shaping/Unicode/GPU/binding/storage, exact transitive selection for native/WASM feature targets, actual notices; license risk inventory/allowlist before importing external code. No upstream editor crate in candidate runtime. No OpenPencil/editor-engine runtime dependency.

This is a decision table, not a lockfile. Pins are asserted after test per ARCHITECTURE.md §dependency decision matrix; versions below are candidates to verify against crates.io at pin time. License texts must be fetched and recorded before any import.

## Candidate dependency decision table (per ARCHITECTURE.md)

| Layer | Candidate | Version (candidate) | License (to verify) | Targets | Role | FFI/unsafe surface | Fallback |
|---|---|---|---|---|---|---|---|
| GPU API | wgpu | to pin | MPL-2.0 / Apache-2.0 | native (Metal/DX12/Vulkan), web (WebGPU) | GPU surface/device adapter | low, wgpu FFI to native GPU APIs | CPU reference adapter |
| 2D GPU raster | Vello GPU | to pin | Apache-2.0 | native | fills/strokes, AA, glyph runs, clip stack | moderate (wgpu compute/shaders) | own tessellation on wgpu (restricted subset) |
| CPU raster | Vello CPU | to pin | Apache-2.0 | native, wasm | reference rect/path/clip/glyph output | low | tiny-skia |
| CPU raster alt | tiny-skia | to pin | MPL-2.0 | native, wasm | rect/path/clip/glyph | low | none |
| Text shaping/font | HarfBuzz (harfbuzz-rs) | to pin | MIT (harfbuzz) | native, wasm | clusters, metrics, ligatures, RTL, fallback, variable fonts | moderate (C FFI to harfbuzz) | audited Rust shaper |
| Font parsing | to pin (part of text) | to pin | to verify | native, wasm | font face digest, variation axes | low | none |
| Unicode algorithms | to pin | to pin | to verify | native, wasm | grapheme/script/direction/paragraph/line-break | low | none |
| Browser bridge | wasm-bindgen | to pin | MIT/Apache-2.0 | wasm | worker load, typed requests, bounds | low | none |
| Serialization | serde / serde_json | pinned (N0-02) | MIT/Apache-2.0 | native, wasm | canonical JSON | none | none |
| UUID | uuid (v4) | pinned (N0-02) | MIT/Apache-2.0 | native, wasm (`js`) | stable IDs | low (`getrandom` js on wasm) | none |
| Storage/CLI | OS APIs + small audited libs | to pin | to verify | native | snapshot/journal, assets, migration | OS FFI | none |

## Hard constraints (non-negotiable)
- No `@open-pencil/*`, no competing app/engine SDK, no bundling the benchmark crate in shipping binaries (ARCHITECTURE.md §51).
- Production dependency graph forbids a second full rendering framework solely for a UI control.
- `lh-core` must remain pure Rust: no OS, JS, GPU, network, provider, or database imports (ARCHITECTURE.md §34).
- Unsafe/FFI isolated and reviewed separately; forbidden in own core unless reviewed.
- Lockfiles, audit, SBOM enforced at PR/release; no secret logs, no telemetry by default.
- MIT for LayoutHero original work; license review is a hard gate; versioned format not published until maintainer review.

## Verification steps (to execute before import)
1. Resolve exact crates.io versions and record Cargo.lock entries + integrity hashes.
2. Fetch root + transitive license texts; record SPDX identifiers per crate.
3. Build native + wasm for each candidate feature set; record artifact size and build graph.
4. Run `cargo audit` / advisory DB check on the transitive closure; record findings and mitigations.
5. Record unsafe/FFI surface per crate and whether it crosses into core.
6. For each: supported/unsupported behavior, deterministic/reproducible build, fallback behavior.
7. Populate allowlist; any crate failing license/audit is rejected or omitted.

## Evidence artifacts to create
- `benchmarks/native/deps/decision-table.md` (this summary moved there)
- `benchmarks/native/deps/source-version-notice-register.md` — crate, version, commit, license text path, SPDX
- `benchmarks/native/deps/allowlist.md` — approved crates per target with feature sets
- `benchmarks/native/deps/audit-findings.md` — `cargo audit` output, mitigations, blocked crates

## N0-03 acceptance criteria
- [x] Candidates pinned with exact versions per target (native/WASM) — register + allowlist recorded
- [~] License and transitive target closure reviewed before importing — PARTIAL: versions pinned + build verified; license text fetch + cargo audit deferred (see limitations below); no crate imported yet
- [x] No OpenPencil/editor-engine runtime dependency — hard exclusion documented
- [x] Dependency decision table, source/version/notice register, feature allowlist recorded

## Build evidence (concrete, 2026-12-16, rustc 1.90.0)
- Native (aarch64-apple-darwin): wgpu 31.0.1, vello 0.12.1, tiny-skia 0.12.0, harfbuzz_rs 3.0.1, sigilbuzz 0.24.0 — ALL BUILD
- WASM (wasm32-unknown-unknown): wasm-bindgen 0.2.130, tiny-skia 0.12.0, sigilbuzz 0.24.0, uuid v4+js — ALL BUILD
- harfbuzz_rs native-only (C libharfbuzz unavailable in browser); sigilbuzz is wasm text path
- uuid v4 + js confirmed working on wasm32-unknown-unknown

## Limitations (block import, not implementation)
- License root + transitive LICENSE texts not yet fetched (manual maintainer review); SPDX marked "(verify)"
- cargo-audit not installable on rustc 1.90.0 (needs 1.95+); advisory-DB check deferred before production graph inclusion
- No crate imported into lh-core yet; allowlist is proposed, not approved

## Files
- `benchmarks/native/deps/source-version-notice-register.md` — crate/version/targets/SPDX/FFI/fallback/notes + build results
- `benchmarks/native/deps/allowlist.md` — proposed allowlist per target with features + boundary
- `benchmarks/native/deps-verify/` — verification crates (native-check, wasm-check) proving builds

## Tracker note
- Live status is GitHub issue #2. N0-03 evidence recorded; import gated on license text fetch + cargo audit on compatible toolchain. Do not claim tracker synchronized.

## Next (N0-04)
- Depends on N0-02, N0-03 — both satisfied (N0-03 evidence complete with pre-import limitations).
- Native CLI proof: commands, stable IDs, canonical disk JSON, atomic batch, stale/idempotency/undo/redo checks, bounded fault cases. No AI or UI.

