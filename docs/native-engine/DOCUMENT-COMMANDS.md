# Canonical document, graph, commands and durability

Proposed design; version numbers, extension and field schema require review after M0. The v1 schema is not the previous JavaScript test fixture. It must remain implementable in browser and native without loss.

## Package and canonical graph

| Record | Purpose / essential fields |
|---|---|
| Manifest | `formatVersion`, project/document IDs, title, explicit units, selected branch, revision, required feature/extension capabilities, asset/font hashes, schema version. Created/updated metadata separate from semantic content hashing. |
| Page | Stable ID, name, ordered root IDs, viewport metadata optional and separate. |
| Node | Stable UUID-like opaque ID, node kind, parent ID, ordered child IDs, title, lock/visibility, design intent, transform, semantic role, references. Type-discriminated fields, not arbitrary property maps. |
| Layout | None/row/column initially, grid later; sizing intent fixed/fill/hug/min/max, gaps/padding, alignment, constraints, overflow policy, breakpoint override map. Derived world/local resolved bounds excluded. |
| Paint/style | Typed color space/value, solid/gradient/stroke/radius/opacity/effects/text; token binding and explicit fallback diagnostics. No raw executable CSS. |
| Text | UTF-8 string and normalized style spans with explicit offset encoding, font refs/variations/language/direction, line/paragraph rules. Caret/selection not canonical. |
| Component | Definition and slots, instance reference, stable variant IDs, typed override paths and inheritance; cycles forbidden, definitions not mutable through instances without explicit command. |
| Token | Typed name/id, modes, literal or alias, unit/type, aliases checked for cycles/mismatch. |
| Assets/fonts | Content hashes, MIME, byte sizes, dimensions and provenance/license; portable project-relative references only, no secrets/absolute paths. Missing blobs explicit diagnostics. |
| Product map | Requirement, journey, screen, state, breakpoint and decision IDs linked to real nodes/components; distinct from scene tree. V3.1 references preserved as metadata, not URLs into prototype. |
| History | Revisions and parent references, atomic batches, inverse or delta, actor attribution, content digest and diagnostics; state restore creates new revision. |

Propose portable directory/archive (`manifest.json`, `document.json`, `assets/<sha256>`, optional revision history/extensions, `fonts/` only where redistribution permitted). Archive magic/type + schema, not extension alone; still check extension collision before public naming. Native store may be SQLite or atomic snapshot+journal; storage implementation is not file format. Diff-friendly JSON canonical ordering, stable IDs, stable semantic hashes; sort map keys, arrays preserve semantic order. Never silently omit unknown required features. Optional opaque metadata may be preserved if bounded and safe, report ignored semantics; unsupported required feature rejects import. Explicit schema migration with backup, no in-place overwrite until validation passes. Distinguish normalized semantic equality from byte equality of compressed archives.

## Invariants and numeric decisions to test
- Unique IDs globally per document; exactly one parent for nonroot, matching child links, roots owned by one page, no cycles, bounded tree/refs/count. No implicit cross-document reference. Copy/paste must remap IDs and asset refs atomically. Deleted IDs cannot be silently reallocated; define undo restoration explicitly.
- Propose signed integer fixed units `1/1024` logical CSS px for canonical lengths/positions with checked range <= 2^40 units (safe integers at JS JSON interface). Nonnegative dimensions; percentages, scale/rotation and color channels get explicit fixed representation and bounded range, rather than ambiguous mixed floats. Use checked widened arithmetic for intermediate sizes; overflow returns diagnostic, never wraps/clamps silently. Derived transforms, paths, raster and font metrics may use validated f64/f32 where necessary; tolerances defined in benchmark contract. Quantization at boundaries only; no repeated rounding of canonical inputs. Trial this encoding against design precision and compatibility in N0-02 before format commitment.
- UTF-8 canonical spans use byte offsets on valid grapheme-safe editing boundaries; host adapters explicitly map UTF-16/platform indices to scalar/grapheme/cluster maps. Define normalization policy: preserve original Unicode text, normalize only documented identifier/search keys not user text. Reject invalid span ranges; handle IME composition without splitting grapheme or committing partial composition.
- Visible/locked behavior inherited down graph; mutation scope validated for affected subtree/refs; component/tokens type-consistency; branch references pinned to revisions, not mutable raw pointers. Explicit diagnostics for absent font or geometry overflow. User assets untrusted data, no embedded execution. Provide parser limits on file size, nodes, text length, reference depth, recursion and decoded bytes, selected in M0/M1 measurements and enforced before allocation, never infinite recursion from malformed cycle.

## Operation categories and transactions
`CreateNode`, `UpdateText`, `SetStyle`, `SetLayout`, `Reorder`, `Move`, `Delete`, `Duplicate`, `SetToken`, `DefineComponent`, `CreateInstance`, `SetOverride`, `BindAsset`, `SetRequirement`, `LinkScreen`, and later advanced vector operations. MVP supports only declared subset; no generic arbitrary function execution. Each op carries a stable operation ID, explicit target ID, typed fields, and flags that do not grant permission. Validation resolves all dependencies and generates impacted IDs/diagnostics incl. protected/locked ancestors, limits, type and scope. No automatic multi-project overwrite.

```text
request -> parse bounded schema -> authenticate/authorize host actor + scope
        -> check document/branch/revision and idempotency digest
        -> stage copy/delta; validate all ops and graph invariants
        -> compute affected layout and rule evidence in isolated snapshot
        -> preview diff -> explicit approval for scoped AI/external writes
        -> recheck revision/approval/permissions -> storage transaction
        -> publish new committed revision + ChangeSet or fail without mutation
        -> invalidate derived caches by impact -> notify subscribers
```
UI local owner simple edits may use policy-approved direct batch without modal, still same validation. AI/external changes default propose; approval bound to actor, project, branch, revision, digest, scope and expiration; approval consumed atomically with commit, one-use. `expectedRevision` and `(actor,doc,operationId,digest)` support retries; same ID/different payload fails. Preview lifecycle `draft -> ready -> stale/rejected/applied/expired`. No successful save status until durable commit. Storage failure leaves old durable revision and editable dirty buffer/recovery export state; no inconsistent split between journal, index and canonical snapshot. If process dies mid-commit, restart recovers last complete verified transaction.

Undo/redo is not rewind of global pointer: undo constructs new batch/restored delta referencing original revision, verifies no conflicting subsequent edits; if conflict returns explicit resolution rather than restoring unrelated content. Redo repeats semantic intent at new revision or conflicts. Bounded history/checkpoint compaction, preserve user-visible undo window and pinned branches; never discard retained data silently. Future collaboration M6 separate ADR: CRDT/merge operation reconciliation must pass canonical validation, roles, explicit conflicts and idempotency. No realtime last-writer-wins bypass. Exploration branch shares immutable base, diff by stable IDs and semantic values, three-way merge in transaction; structural changes and token propagation have dependency-aware conflicts. M1 local single writer, multi-tab/window revision lease/conflict test before syncing.

## Storage adapters and platform boundaries
| Host | Local adapter direction | Recovery proof |
|---|---|---|
| Native CLI/desktop | Project directory/atomic snapshot and journal or audited SQLite transaction + asset blob store | Kill during write, disk full, checksum mismatch, rename/permissions, concurrent process lock; old durable revision recoverable |
| Web/WASM | Host IndexedDB transactional checkpoints and optional OPFS blob store | Quota, denied persistence, crash/reload, two tabs, private mode, eviction; explicit download backup |
| Optional hosted | Versioned metadata/revision store and content-addressed blob objects | Tenant auth, optimistic revision, backup and restore, migration rollback; M5+ only |

Storage is host-provided `load`, `commit(expected_revision, delta/snapshot, digest)`, `enumerate`, `read_blob`, `put_staged_blob`, `recover`, `export_backup`. No absolute filesystem path accepted from tools; local CLI sandboxed to project root. Canonical project exports omit credentials, host access tokens and machine-specific state. OS keychain or separate encrypted secret service; browser never embeds keys in document/localStorage. Capture crash/recovery and migration tests with synthetic fixtures and actual errors. Every boundary rejects malformed data before the command service touches state.

## M0/M1 verification
Initial minimal proof includes versioned document, 20 frames × 25 real nodes, create/edit, duplicate ID and cycle rejection, text mutation, transaction rollback, stale revision, idempotency digest, undo/redo as new revision, persistence roundtrip, corrupt input and simulated commit failure. Native and WASM runs compare canonical digests and meaningful diagnostics. Fuzz graph operations and import limits; use property-based randomized valid sequences and invalid mutations, recorded seeds and counterexamples. Full component/token/native format/remote collaboration behavior remains later mapped milestones.
