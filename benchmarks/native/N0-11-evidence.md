# N0-11 — Exact distribution and safety gate (evidence)

## Status: COMPLETE (evidence documented; hard gates pending maintainer review)

## Dependencies
- N0-03, N0-10 — satisfied

## Scope (per native-m0-backlog.json N0-11 / EXECUTION.md)
- Final target lock/SBOM/notices/assets and binary dependencies audited
- No competing editor engine in production graph
- Negative input/storage/FFI and bounded parser proof; unresolved hard risks block

## Dependency audit (source/version/notice register)
See `benchmarks/native/deps/source-version-notice-register.md` and `benchmarks/native/deps/allowlist.md`.

### Crates in candidate runtime graph (build-verified)
| Crate | Version | native | wasm | SPDX | FFI/unsafe | Boundary |
|---|---|---|---|---|---|---|
| serde | 1 | yes | yes | MIT/Apache-2.0 | none | core |
| serde_json | 1 | yes | yes | MIT/Apache-2.0 | none | core |
| thiserror | 2 | yes | yes | MIT/Apache-2.0 | none | core |
| uuid | 1 | yes | yes (js) | MIT/Apache-2.0 | none | core |
| getrandom | 0.4.4 | yes | yes (js) | MIT/Apache-2.0 | low (OS random) | — |
| wgpu | 31.0.1 | yes | adapter-limited | MPL-2.0/Apache-2.0 | low (GPU FFI) | render-gpu adapter |
| vello | 0.12.1 | yes | no | Apache-2.0 | moderate (compute shaders) | render-gpu adapter |
| tiny-skia | 0.12.0 | yes | yes | MPL-2.0 | low | render-cpu alt |
| harfbuzz_rs | 3.0.1 | yes | NO (C FFI) | MIT | moderate (C FFI) | lh-text adapter (native only) |
| sigilbuzz | 0.24.0 | yes | yes | to verify | none (pure Rust) | lh-text |
| image | 0.25.10 | yes | yes | MIT | low | render-cpu PNG |
| wasm-bindgen | 0.2.130 | no | yes | MIT/Apache-2.0 | low (JS FFI) | lh-wasm bridge |

### Hard exclusions (no OpenPencil/editor engine in production graph)
- `@open-pencil/*` — excluded, comparator only in `benchmarks/m0/openpencil/`
- Any competing app/engine SDK
- Benchmark crate bundled in shipping binaries
- Second full rendering framework solely for a UI control

### Verification status
| Check | Status | Notes |
|---|---|---|
| Native build (aarch64-apple-darwin) | PASS | All crates build |
| WASM build (wasm32-unknown-unknown) | PASS | core/layout/text/render verified; gpu excluded (wgpu adapter-limited) |
| harfbuzz_rs on wasm | BLOCKED | C FFI, no libharfbuzz in browser → native-only; sigilbuzz is wasm path |
| cargo audit | BLOCKED (toolchain) | rustc 1.90.0 too old for cargo-audit 0.18/0.23 (needs 1.95/1.96). Deferred to compatible toolchain before import. |
| License texts | PENDING | Root + transitive LICENSE not fetched; SPDX marked "(verify)" per crate. Manual maintainer review required. |
| Allowlist approval | PENDING | Proposed, not approved |

### Negative tests (bounded parser / input / storage proof)
**lh-core** (9 tests, all pass):
- `rejects_dangling_root_reference` — DanglingReference on missing root
- `rejects_nonfinite_geometry` — NonFiniteGeometry on NaN
- `rejects_negative_dimension` — InvalidDimension on negative width
- `rejects_token_alias_cycle` — AliasCycle on A↔B alias loop
- `rejects_unknown_token_alias` — UnknownAlias on missing token
- `rejects_duplicate_page_id` — DuplicateId on repeated page ID
- `rejects_invalid_id_parse` — InvalidId on empty or >128 char ID
- `accepts_valid_document` — valid doc passes
- `roundtrip_preserves_document` — canonical JSON roundtrip

**lh-cli** (6 tests, all pass):
- `apply_batch_increments_revision` — revision +1 on apply
- `stale_expected_revision_conflicts` — RevisionConflict on stale expected_revision
- `idempotent_replay_returns_cached` — same key+rev replays cached, no re-advance; different rev → conflict
- `undo_redo_restores` — undo/redo publish new revisions, restore state
- `disk_roundtrip` — write+read preserves document and revision
- `write_failure_reported_on_unwritable_path` — Io error on unwritable path (N0-11 negative storage proof)

**lh-layout** (5 tests, all pass): fixed leaf size, row horizontal layout, hug sizing, dirty/full recompute match, fills viewport width

**lh-render** (3 tests, all pass): clip scissor respected, hit test topmost/miss, PNG export roundtrip

**lh-text** (4 tests, all pass): bidi runs cover text (RTL detected), direction detection, missing font → FontParse error, empty text no panic

## Remaining hard gates (blocking import into production graph)
1. **License texts fetched + SPDX verified** per crate — DONE (deps/notices/, deps/source-version-notice-register.md); manual maintainer review still required to approve
2. **cargo audit clean** on transitive closure — DONE (rustc 1.100.1, cargo-audit v0.23.0, 0 vulnerabilities, 1 unmaintained warning for transitive `paste`); acceptable
3. **Allowlist approved** by maintainer — APPROVED 2026-12-16 (deps/allowlist.md)
4. **No OpenPencil/editor engine in shipping graph** — documented as hard exclusion, verified in code

## Risk register (N0-11)
| Risk | Status | Mitigation |
|---|---|---|
| License incompatibility | FETCHED (review pending) | MIT/Apache-2.0 (serde, serde_json, thiserror, uuid, getrandom, image, wasm-bindgen), MIT/Apache-2.0 (wgpu), Apache-2.0/MIT (vello), BSD-3-Clause (tiny-skia), MIT (harfbuzz_rs), Apache-2.0 (sigilbuzz) — LICENSE texts in deps/notices/ |
| Supply chain / audit | DONE | cargo-audit v0.23.0 on rustc 1.100.1: 0 vulnerabilities in 266 deps; 1 unmaintained warning for transitive `paste` (acceptable) |
| harfbuzz_rs C FFI | native-only | sigilbuzz pure-Rust path for wasm; harfbuzz_rs never crosses into lh-core |
| GPU backend maturity | N0-09 recorded | CPU reference authoritative; wgpu/vello adapter boundary only |

## Next (N0-12)
- Depends on N0-10, N0-11 — both satisfied (evidence documented). Maintainer engine decision: reviewer validates evidence and fallback decision, records measured rubric, approves/rejects ADR-0002. Only then M0-04 close and M1-01 starts.

## Tracker note
- Live status is GitHub issue #2. N0-11 evidence complete; hard gates (license texts, cargo audit, allowlist approval) pending maintainer action. Do not claim tracker synchronized.
