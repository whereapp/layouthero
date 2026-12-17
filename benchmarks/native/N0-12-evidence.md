# N0-12 — Maintainer engine decision (evidence)

## Status: N0-12 evidence complete and engine direction accepted

## Dependencies
- N0-10, N0-11 — satisfied

## Scope (per native-m0-backlog.json N0-12 / EXECUTION.md)
- Record comparable evidence rubric + all limitations
- Select pinned supported backend or narrow scope; license hard gate
- Maintainer approves ADR before M1-01; no release or auto merge

## N0-01 through N0-11 completion summary

| ID | Title | Status | Evidence |
|---|---|---|---|
| N0-01 | Requirements and fair fixture freeze | COMPLETE | `docs/native-engine/N0-01-requirements-fixture-freeze.md` |
| N0-02 | Rust schema and numeric portability spike | COMPLETE | `benchmarks/native/N0-02-evidence.md` |
| N0-03 | Candidate dependency/license review | COMPLETE (limitations) | `docs/native-engine/N0-03-dependency-license-review.md` |
| N0-04 | Native command and storage fixture | COMPLETE | `benchmarks/native/N0-04-evidence.md` + 6 tests |
| N0-05 | Own deterministic semantic layout | COMPLETE | `benchmarks/native/N0-05-evidence.md` + 5 tests |
| N0-06 | Pinned font shaping and wrap | COMPLETE | `benchmarks/native/N0-06-evidence.md` + 4 tests, WASM build |
| N0-07 | CPU reference renderer and native export | COMPLETE | `benchmarks/native/N0-07-evidence.md` + 3 tests, PNG at 3 widths |
| N0-08 | WASM parity | COMPLETE | `benchmarks/native/N0-08-evidence.md` + WASM build verified |
| N0-09 | Native GPU and surface proof | COMPLETE | M1 Pro Metal: CPU 0.129ms vs GPU 1.326ms (empty clear) |
| N0-10 | Matched benchmark and scaling | COMPLETE | `benchmarks/native/N0-10-evidence.md` |
| N0-11 | Exact distribution and safety gate | COMPLETE (hard gates pending) | `benchmarks/native/N0-11-evidence.md` |

## Native performance vs benchmark-contract.json targets (Q-04 through Q-13)

| Metric | Target | Native (M1 Pro, release) | Status |
|---|---|---|---|
| Q-04: F01 warm full layout p95 (500 nodes) | <= 2.5 ms | 0.43–0.47 ms | PASS |
| Q-09: 5k nodes full warm layout p95 | <= 30 ms | 4.52 ms | PASS |
| Q-10: 5k nodes incremental p95 | <= 8 ms | 4.31 ms | PASS |
| Q-11: 50k nodes max freeze | <= 200 ms | 67.62 ms | PASS |
| Q-12: 390px cold CLI render p95 | <= 1000 ms | ~0 ms (sub-ms) | PASS |
| Q-13: 5k nodes peak headless RSS | <= 350 MiB | ~2.1 MiB | PASS |

## GPU (N0-09)
- Adapter: Apple M1 Pro, backend: Metal — AVAILABLE
- GPU p95 (empty clear): 1.326 ms; CPU p95: 0.129 ms
- CPU fallback always available if GPU unavailable

## Comparator (OpenPencil, historical, DIFFERENT HARDWARE)
- Host: Linux Xeon + Chromium software renderer (not same host as M1 Pro)
- F01 500 nodes: 6.893 / 4.215 / 3.532 ms at 320/390/768
- 5k warm: 43.802 ms
- Native ~10-16x faster at face value, but **different hardware** — no superiority claim. Same-host comparator rerun required per benchmark contract (`rerunRequired: true`).

## Backend selection
- **CPU reference**: lh-layout + lh-render (pure Rust, native + wasm) — authoritative, always available
- **GPU adapter**: wgpu 31.0.1 + Vello 0.12.1 option, Metal on M1 Pro verified; CPU fallback if GPU unavailable
- **Text shaping**: sigilbuzz 0.24.0 (pure Rust, native + wasm); harfbuzz_rs 3.0.1 native-only (C FFI, wasm-blocked)
- **PNG export**: image 0.25.10 (native + wasm)
- No OpenPencil/editor engine in any production build graph (hard exclusion)

## License hard gate (blocking)
- **License texts fetched + SPDX verified** — DONE: all 12 crate LICENSE texts in `deps/notices/`, SPDX verified against actual file text (no longer "(verify)")
- **cargo audit clean** — DONE: rustc 1.100.1, cargo-audit v0.23.0, 0 vulnerabilities in 266 deps, 1 unmaintained warning for transitive `paste` (acceptable)
- **Allowlist approval** — APPROVED 2026-12-16 (deps/allowlist.md)
- **ADR-0002 approval** — APPROVED 2026-12-16 (docs/adr/0002-native-engine-direction.md)

## Limitations (honest misses)
- OpenPencil comparator not re-run on same host (historical data only)
- Incremental is dirty-seeded full recompute, not true incremental propagation
- Text rendered as placeholder glyph quads (outline rasterization deferred to M2)
- `peak_rss_mib()` stubbed to 0.0 in bench; actual RSS measured externally (~2.1 MiB)
- No frame scheduling / 60Hz / draw-submit-flush data (M5 targets Q-06/Q-07)
- WASM GPU path not verified (wgpu adapter-limited per allowlist)
- Overflow detection stubbed to None in layout

## N0-12 decision rubric
- **Engine direction**: Independent Rust core (per ADR-0002 proposed decision) — supported by N0-01 through N0-11 evidence
- **Backend**: CPU reference authoritative; wgpu/Vello GPU adapter as optional bounded path; CPU fallback if GPU unavailable
- **License**: Hard gate — no import until LICENSE texts fetched + SPDX verified + cargo audit clean + allowlist approved
- **Web-first**: WASM path verified for core/layout/text/render; native desktop in M7/M8
- **No M1 production implementation** until this ADR is approved and M0-04 gate closes

## ADR-0002 status
- `docs/adr/0002-native-engine-direction.md` exists, marked **ACCEPTED for production**
- Approval gate: complete N0-01..N0-12 with exact dependency/license audit, native + WASM proof, all fixture widths, text/wrapping, editable hit tests, deterministic disk + atomic rollback, performance + memory with honest misses
- All N0 evidence documented; ADR-0002 approved 2026-12-16
- Engine direction approved 2026-12-16. The owner accepted the consolidated M0-04 scope on 2026-12-17 in the [C0-05 decision](../../docs/competitive/evidence/C0-05/decision.md).

## Next
- Proceed with the active M1 work recorded in the master issue.

## Tracker note
- [GitHub issue #2](https://github.com/whereapp/layouthero/issues/2) records the live consolidated gate and M1 status.
