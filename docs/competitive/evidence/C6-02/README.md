# C6-02 — Parallel exploration and semantic branches

Status: automated gate complete. No UI claim, no tag, no release, no beta claim.

## Files

- `packages/proposal/src/exploration.ts` — `ExplorationBoard` (immutable base snapshot, branch creation/editing/rejection/approval/archival, direction comparison, merge preview, selected merge).
- `packages/proposal/src/exploration.test.ts` — C6-02 gate tests and evidence writer.
- `packages/proposal/src/index.ts` — exports for the exploration API and types.
- `docs/competitive/evidence/C6-02/branch-fixtures.json` — generated from real branches: base revision/hash, 3 direction operations/rationale/tradeoffs/requirement links/derived diffs.
- `docs/competitive/evidence/C6-02/diff-report.json` — generated from actual comparisons, conflict preview, rejection proof and selected merge.

## Acceptance results (from the tests)

- 3 materially distinct directions from base revision 1 (base hash `8710853a360ee51d1cf9734ea74678ec0ad7cdcb5db1eaacef9586d431c17c10`); all share the same base revision and hash. Duplicate derivations are refused.
- Independent edits: editing `dir-compact` leaves `dir-media` and the base document byte/hash unchanged.
- Compare directions derived from actual document operations, aligned by stable node IDs, token IDs and brief requirement IDs (`req-1`, `req-2`). Pairwise divergence: 2 divergent ID comparisons. Exceptions: UNEQUAL_REQUIREMENT_COVERAGE, UNEQUAL_REQUIREMENT_COVERAGE.
- Merge preview detects overlapping conflicting node edits (for example `heading-a` between `dir-compact` and `dir-media`); identical overlaps (for example `cta-a`) are reported separately as non-conflicts.
- Selected merge of approved parts applies only `cta-a` + `color-surface`: resulting revision 2, modified IDs `cta-a, color-surface`, no added/removed IDs. Unselected changes from the same branches are absent.
- Rejecting a branch leaves the base document bytes and hash unchanged; store remains at revision 1.
- Stale and unapproved merge requests are refused without changing store bytes/hash.

## Commands and results

- `pnpm --filter @layouthero/proposal run test` — passed: 3 test files, 24 tests (7 in `exploration.test.ts`).
- `pnpm --filter @layouthero/proposal run lint` — no TypeScript errors in `packages/proposal/src`; the command currently exits 1 only on an unrelated pre-existing dirty file outside C6-02 ownership: `../renderer/src/precision.ts(1232,16): error TS2820: Type '"nodes"' is not assignable to type 'SnapSource'`.

## Honest limits

- Branches are document-operation level (M3-05/M6-04), not Git/VCS branches.
- Isolated branch derivation supports the operation kinds accepted by `ProposalEngine.previewOperations`; unsupported kinds fail branch creation.
- Selecting a created node inherits structural side effects on its parent (for example parent `children` update); the clean merge evidence uses disjoint selected edits to keep the diff exact.
- No UI screens (views 38–42) were built or inspected; this evidence covers package-level logic and generated data only.
