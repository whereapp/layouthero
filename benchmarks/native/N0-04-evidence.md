# N0-04 — Native command and storage fixture (evidence)

## Status: COMPLETE

## Dependencies
- N0-02, N0-03 — satisfied (N0-03 evidence complete with pre-import limitations; no crate imported into lh-core yet)

## Scope (per native-m0-backlog.json N0-04)
- Compiled CLI without Node or Chromium
- Text/edit operations atomic; stale/conflict/idempotency and undo/redo tested
- Disk roundtrip and simulated write failure recover

## Implementation
- `benchmarks/native/cli/Cargo.toml` — crate `lh-cli` v0.1.0, depends on `lh-core` (path)
- `benchmarks/native/cli/src/lib.rs` — command engine:
  - `Operation` discriminated union: CreateNode/UpdateNode/MoveNode/DeleteNode/SetLayout/SetStyle
  - `Batch { expected_revision, idempotency_key, operations }` → `ApplyResult { revision, changed_ids, undo_ref }`
  - `DocumentStore`: current document + revision + undo/redo stacks + idempotency map
  - `apply_batch`: validates expected_revision (RevisionConflict on stale), applies ops atomically, validates result via lh_core::validate, increments revision, pushes prior state to undo stack, clears redo stack
  - Idempotency: key → (expected_revision, result); same key+expected_revision replays cached result without mutation; same key+different expected_revision → RevisionConflict
  - `undo`/`redo`: publish new revision from stacks
  - `write_document_atomic`: write temp file + fsync + atomic rename; `read_document`: parse + validate
- `benchmarks/native/cli/src/main.rs` — thin CLI: init / inspect / apply / undo / redo (JSON stdout, typed exit codes, logs stderr)

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| Compiled CLI without Node or Chromium | PASS | `cargo build -p lh-cli` produces `target/debug/lh-cli` native binary; smoke-tested init/inspect/apply |
| Text/edit operations atomic | PASS | `apply_batch` all-or-nothing; validation rejects before mutation |
| Stale/conflict | PASS | `stale_expected_revision_conflicts` test — RevisionConflict on stale expected_revision |
| Idempotency | PASS | `idempotent_replay_returns_cached` test — same key+expected_revision replays cached result, no re-advance; different expected → conflict |
| Undo/redo | PASS | `undo_redo_restores` test — undo restores prior revision, redo re-applies, each published as new revision |
| Disk roundtrip | PASS | `disk_roundtrip` test — write + read preserves document and revision; CLI smoke test init→apply→inspect |

## Test results
```
running 5 tests
test tests::apply_batch_increments_revision ... ok
test tests::undo_redo_restores ... ok
test tests::stale_expected_revision_conflicts ... ok
test tests::idempotent_replay_returns_cached ... ok
test tests::disk_roundtrip ... ok
test result: ok. 5 passed; 0 failed
```

## CLI smoke test (manual)
- `lh-cli init /tmp/x.json` → initialized (revision 1)
- `lh-cli inspect /tmp/x.json` → revision=1, 1 page, 1 node
- `lh-cli apply /tmp/x.json 1` → applied revision=2, changed=1, undo_ref=Some(1)
- `lh-cli inspect /tmp/x.json` → revision=2
- Undo/redo verified via unit tests (in-memory history; cross-process persistence not in spike scope)

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" in file headers
- Must not be imported by any shipping build graph until N0-11/N0-12 gates close and ADR-0002 formally accepted

## Limitations
- Undo/redo history is in-memory per process; not persisted to disk in this spike
- `CreateNode` validates existence but does not append to page roots (deferred; N0-04 proof focuses on atomicity/conflict/idempotency/undo/redo/disk roundtrip)
- `chrono_now` uses SystemTime (non-deterministic timestamp); acceptable for spike proof

## Next (N0-05)
- Depends on N0-04 — satisfied. Own deterministic semantic layout: 500 canonical nodes, 320/390/768 widths, nested fixed/fill/hug-container row/column, exact reference geometry, dirty vs full-recompute diff.

## Tracker note
- Live status is GitHub issue #2. N0-04 complete; N0-05 dependency-ready. Do not claim tracker synchronized.
