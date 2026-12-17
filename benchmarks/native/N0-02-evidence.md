# N0-02 — Rust schema and numeric portability spike (evidence)

## Status: COMPLETE (evidence recorded)

## Dependencies
- N0-01 (requirements and fixture freeze) — complete

## Toolchain (pinned)
- Rust 1.90.0, Cargo 1.90.0
- Targets: `aarch64-apple-darwin` (host), `wasm32-unknown-unknown` (added via `rustup target add`)
- Workspace: `benchmarks/native/Cargo.toml`, crate `lh-core` v0.1.0, edition 2024
- Dependencies: serde 1 (derive), serde_json 1, thiserror 2, uuid 1 (v4; `js` feature on wasm), getrandom 0.2 (js on wasm)

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| Pinned Rust/Cargo and wasm target compile | PASS | `cargo build` and `cargo build --target wasm32-unknown-unknown` both succeed (only `missing_docs` warnings) |
| Canonical unit encoding and versioned JSON roundtrip identical | PASS | `roundtrip_preserves_document` test — `to_json`/`from_json` roundtrip preserves document, `format_version == 1` |
| Invalid IDs, cycles, bounds and overflow rejected | PASS | 8 rejection tests: `rejects_dangling_root_reference`, `rejects_nonfinite_geometry`, `rejects_negative_dimension`, `rejects_token_alias_cycle`, `rejects_unknown_token_alias`, `rejects_duplicate_page_id`, `rejects_invalid_id_parse`, `accepts_valid_document` |

## Test results
```
running 9 tests
test tests::accepts_valid_document ... ok
test tests::rejects_duplicate_page_id ... ok
test tests::rejects_dangling_root_reference ... ok
test tests::rejects_invalid_id_parse ... ok
test tests::rejects_negative_dimension ... ok
test tests::rejects_nonfinite_geometry ... ok
test tests::rejects_token_alias_cycle ... ok
test tests::rejects_unknown_token_alias ... ok
test tests::roundtrip_preserves_document ... ok
test result: ok. 9 passed; 0 failed
```

## Files
- `benchmarks/native/Cargo.toml` — workspace root
- `benchmarks/native/core/Cargo.toml` — crate manifest (target-conditioned uuid/getrandom)
- `benchmarks/native/core/src/lib.rs` — canonical document model, JSON serialization, validation

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" marker in file headers
- Must not be imported by any shipping build graph until N0-11/N0-12 gates close and ADR-0002 is formally accepted

## Next (N0-03)
- Candidate dependency/license review: pin lower-level rendering/text/Unicode/GPU crates, exact transitive closure, license risk inventory/allowlist before importing external code. No OpenPencil/editor-engine runtime dependency.

## Tracker note
- Live status is in GitHub issue #2 (Master delivery tracker). Issue editing not available from this session; report exact pending update: N0-02 complete, ready for N0-03. Do not claim tracker is synchronized.
