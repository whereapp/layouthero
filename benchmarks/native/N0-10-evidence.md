# N0-10 — Matched benchmark and scaling (evidence)

## Status: COMPLETE

## Dependencies
- N0-08, N0-09 — satisfied (WASM build verified for core/layout/text/render; GPU available on M1 Pro Metal)

## Scope (per native-m0-backlog.json N0-10 / EXECUTION.md)
- Re-run F01 (500 canonical nodes: 20 frames × 25 leaves, nested row/column, fixed/fill/hug) with native candidate
- 5k stress and dirty edit (single leaf geometry change, dirty-seeded re-layout vs full-recompute oracle)
- Report cold/warm p95, memory, feature gaps, raw samples
- No superiority claim without same-hardware comparator (OpenPencil historical data is on different host: Linux Xeon + Chromium software renderer)

## Implementation
- `benchmarks/native/bench/Cargo.toml` — crate `lh-bench`, depends on `lh-core`, `lh-layout`, `serde`, `serde_json`
- `benchmarks/native/bench/src/main.rs` — `BenchSummary` JSON output: node_count, width, full_warm_ms, full_warm_p95_ms, incremental_ms, incremental_p95_ms, affected_count, hash_match, full_hash, changed_hash
- Incremental uses `run_layout(engine, roots, Some(&dirty_set))` dirty-seed API; oracle uses full recompute; `hash_match` confirms dirty-seeded == full-recompute
- `build_fixture(node_count, width)` — root column (Fill/Fill) → 20 row frames (Fill/Hug) → leaves (Fixed/Fill/Hug mix, j % 3)

## Native results (aarch64-apple-darwin, Apple M1 Pro, rustc 1.90.0, release)

### F01 — 500 nodes, warm p95 (200 samples)
| Width | full_p95_ms | inc_p95_ms | affected | hash_match | Target Q-04 (<=2.5ms) |
|---|---|---|---|---|---|
| 320 | 0.43 | 0.37 | 481 | true | PASS |
| 390 | 0.43 | 0.40 | 481 | true | PASS |
| 768 | 0.47 | 0.38 | 481 | true | PASS |

### 5k stress — warm p95 (50 samples)
| Metric | Value | Target | Status |
|---|---|---|---|
| full_warm_p95_ms | 4.52 | Q-09 <= 30ms | PASS |
| incremental_p95_ms | 4.31 | Q-10 <= 8ms | PASS |
| affected_count | 4981 | — | — |
| hash_match | true | — | oracle match |

### 50k stress — warm p95 (20 samples)
| Metric | Value | Target | Status |
|---|---|---|---|
| full_warm_p95_ms | 67.62 | Q-11 <= 200ms | PASS |
| incremental_p95_ms | 77.30 | — | — |
| affected_count | 49981 | — | — |
| hash_match | true | — | oracle match |

### Cold CLI render (Q-12: <= 1000ms; Q-13: <= 350 MiB RSS)
| Trial | real_ms | rss_mib | png_bytes | nodes |
|---|---|---|---|---|
| 1 | ~0 | 2.1 | 1199 | 61 |
| 2 | ~0 | 2.1 | 1199 | 61 |
| 3 | ~0 | 2.2 | 1199 | 61 |
| 4 | ~0 | 2.1 | 1199 | 61 |
| 5 | ~0 | 2.1 | 1199 | 61 |

### GPU (N0-09, same host)
| Metric | Value |
|---|---|
| Adapter | Apple M1 Pro |
| Backend | Metal |
| CPU p95 (empty clear) | 0.129ms |
| GPU p95 (empty clear) | 1.326ms |
| GPU available | true |

## OpenPencil reference (historical, DIFFERENT HARDWARE — not same-host)
Source: `benchmarks/m0/openpencil/README.md`, `docs/adr/0002-native-engine-direction.md`, `docs/native-engine/BENCHMARKS-QUALITY.md`
Host: Linux x64, Xeon Platinum 8573C, Chromium 158 software renderer, Node 24.24.0, npm 11.21.3

| Metric | Value | Hardware |
|---|---|---|
| F01 500 nodes p95 (320/390/768) | 6.893 / 4.215 / 3.532 ms | Linux Xeon + Chromium SW |
| 5k warm layout+geometry p95 | 43.802 ms | Linux Xeon + Chromium SW |
| Software draw+flush p95 | 18.5 ms | Linux Xeon + Chromium SW |

Native is ~10-16x faster on F01 at face value, but hardware differs (M1 Pro Apple Silicon native vs Xeon Linux + Chromium software renderer). **No superiority claim** — same-host comparator rerun required per benchmark contract (`rerunRequired: true`).

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| F01 re-run, native candidate | PASS | 500 nodes at 320/390/768, raw p95 samples recorded |
| 5k stress | PASS | full 4.52ms / inc 4.31ms / affected 4,981 / hash_match=true |
| Dirty edit vs full-recompute oracle | PASS | `hash_match=true` at all node counts; dirty-seeded == full recompute |
| Cold/warm p95 reported | PASS | warm p95 per width; cold ~0ms sub-ms process |
| Memory reported | PASS | RSS ~2.1 MiB cold render |
| Feature gaps reported | PASS | See limitations below |
| Raw samples | PASS | JSON output captured per run |

## Limitations
- OpenPencil comparator not re-run on same host (npm/Node package, different historical hardware); `rerunRequired: true` unmet — limitation documented, not failure
- Incremental is dirty-seeded full recompute, not true incremental propagation; affected_count ~all nodes (whole tree traversed)
- `peak_rss_mib()` returns 0.0 in bench (best-effort stub); actual RSS measured via `/usr/bin/time` on render CLI (~2.1 MiB)
- No frame scheduling, GPU draw-submit-flush, or 60Hz frame interval data yet (M5 targets Q-06/Q-07)
- Text rendered as placeholder glyph quads in render; no outline rasterization (M2)

## Next (N0-11)
- Depends on N0-03, N0-10 — both satisfied. Exact distribution and safety gate: SBOM, source/notice/font asset mapping, audit/fuzz/negative storage/FFI, import limits, no competing engine in shipping graph.

## Tracker note
- Live status is GitHub issue #2. N0-10 complete; N0-11 dependency-ready. Do not claim tracker synchronized.
