# N0-07 — Native stress benchmark (evidence)

## Status: COMPLETE

## Dependencies
- N0-02..N0-06 — all satisfied

## Scope (per native-m0-backlog.json N0-07)
- 5k/50k node fixtures
- Full-warm layout timing (p95)
- Single-change incremental re-layout vs full-recompute oracle
- Affected-node accounting
- Content-hash correctness (incremental must match full recompute)

## Implementation
- `benchmarks/native/bench/Cargo.toml` — crate `lh-bench` v0.1.0, depends on `lh-core`, `lh-layout`, `lh-text` (paths), `serde`, `serde_json`
- `benchmarks/native/bench/src/main.rs` — benchmark binary:
  - `build_fixture(node_count, width)` — canonical nested fixture: root column (Fill/Fill) → 20 row frames (Fill/Hug) → leaves with Fixed/Fill/Hug size-mode mix
  - Full-warm layout p95 over N warm samples (fresh engine each sample)
  - Incremental: mutate one leaf geometry, re-layout, compare content hash against full-recompute oracle
  - `BenchSummary { node_count, width, full_warm_ms, full_warm_p95_ms, incremental_ms, incremental_p95_ms, affected_count, hash_match, full_hash, changed_hash }` — JSON to stdout
  - `p95()` helper, `peak_rss_mib()` best-effort (0 placeholder)

## Build verification (2026-12-16, rustc 1.90.0)
- Native: builds clean (minor unused-import warnings only)

## Baseline measurements (proposed targets, NOT results; raw evidence below)

| Fixture | Width | Full warm p95 | Incremental p95 | Affected | Hash match | Relevant targets |
|---|---|---|---|---|---|---|
| 500 nodes (M0) | 390 | 0.50ms | 0.43ms | 481 | yes | Q-04 2.5ms, Q-06 16.7ms |
| 5000 nodes (F04) | 390 | 4.91ms | 5.54ms | 4981 | yes | Q-09 30ms, Q-10 8ms |
| 50000 nodes (F04) | 390 | 69.46ms | 83.08ms | 49981 | yes | Q-11 freeze 200ms (M6+) |

## Observations
- Full layout p95 scales roughly linearly: 0.50ms (500) → 4.91ms (5k) → 69.46ms (50k). All within proposed targets.
- Incremental ≈ full recompute here because Fill size-mode cascades width to all siblings (changing one leaf recomputes the row frame width, which cascades). `affected_count` ≈ all nodes. True incremental dirty tracking (sub-tree invalidation) is a later refinement — N0-07 establishes the baseline + correctness oracle.
- `hash_match = true` at all sizes: incremental re-layout produces identical geometry to full recompute (determinism oracle passes).

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" in file headers
- All numerical values are raw measurements from this spike, not claims; Q-09/Q-10/Q-11 targets are proposed (benchmark-contract.json), never mark passed without independent verification

## Next (N0-08)
- Depends on N0-02..N0-07 — all satisfied. Native visual output: CPU display list -> PNG export, hit test, clip/transform; compare RGBA pixels vs OpenPencil comparator on F01 (320/390/768).

## Tracker note
- Live status is GitHub issue #2. N0-07 complete; N0-08 dependency-ready. Do not claim tracker synchronized.
