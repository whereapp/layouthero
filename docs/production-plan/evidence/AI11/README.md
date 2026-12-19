# AI11 Evidence — Równoległe kierunki (parallel directions)

- **Card:** AI11 · M6-11 · P1 · Beta · **Wymaga:** AI07
- **Base SHA:** `103736e` (AI09/AI10 committed on top of `343392c`)
- **Scope implemented:** `generateParallelDirections` reuses `ExplorationBoard` (C6-02) to generate separate direction branches from one identical base snapshot. The total budget (`max_tokens`, `max_cost_cents`, `max_operations`) is split across directions with deterministic integer shares that sum to the total. Each direction receives its own clone of the base document and its budget. Successful branches share the same `base_revision`/`base_hash` and have independent branch IDs and operation targets. A timeout in one direction is reported in `failures` (code `TIMEOUT`, signal aborted) and never deletes the other branches. Selected fields of one approved branch are merged through the existing `ExplorationBoard.previewMerge`/`mergeSelected` and `ProposalEngine`/`DocumentStore` command API with stable IDs and undo.
- **Files:**
  - `packages/proposal/src/parallel-directions.ts`
  - `packages/proposal/src/index.ts`
  - `packages/proposal/src/ai11.test.ts`

## Test inputs (synthetic, no network)

- Document `doc-1` revision 1, page `page-1`, root frame `frame-main` with text nodes `headline` (`"Original headline"`) and `subtitle` (`"Original subtitle"`).
- Total budget: `{ max_tokens: 3000, max_cost_cents: 100, max_operations: 12 }`, timeout 500 ms.
- Directions:
  - `direction-a`: `CreateToken token-a`, `UpdateNode headline` text → `"Direction A headline"`, `SetStyle subtitle` paint `{ kind: "solid", r: 220, g: 38, b: 38, a: 255 }`.
  - `direction-b`: `CreateToken token-b`, `UpdateNode headline` text → `"Direction B headline"`.
  - `direction-c`: `CreateToken token-c`, `SetStyle headline` paint `{ kind: "solid", r: 234, g: 88, b: 12, a: 255 }`.
- Timeout test budget: `{ max_tokens: 900, max_cost_cents: 90, max_operations: 9 }`, `timeout_ms: 40`; direction `slow-2` returns a never-resolving promise and records its abort signal; `fast-1` and `fast-3` complete immediately.

## Odbiór — expected vs actual

**Expected:** three directions have a common base and independent IDs; selected fields of one are approved.

**Actual (`AI11 — creates three branches with common base and independent IDs, then approves selected fields of one`):**
- `schema: layouthero.parallel-directions.v1`; `failures: []`; 3 branches with IDs `["direction-a","direction-b","direction-c"]`.
- Common base: 1 distinct `base_hash`, `base_revision` set `{1}`; all branch `base_hash` equal snapshot hash; all three generators received snapshots matching the base canonical JSON and `base_revision: 1`. Base document canonical JSON is unchanged after generation.
- Independent IDs: 3 distinct branch IDs, 3 distinct content hashes; created tokens per branch `added_ids` = `[["token-a"],["token-b"],["token-c"]]`; `modified_ids` = `[["headline","subtitle"],["headline"],["headline"]]`; `removed_ids` = `[[],[],[]]`.
- Comparison: `materially_distinct: true`, `branch_count: 3`.
- Budget split (sums 3000 tokens, 100 cents, 12 operations):
  - `direction-a`: `{ max_tokens: 1000, max_cost_cents: 34, max_operations: 4 }`
  - `direction-b`: `{ max_tokens: 1000, max_cost_cents: 33, max_operations: 4 }`
  - `direction-c`: `{ max_tokens: 1000, max_cost_cents: 33, max_operations: 4 }`
- Approve selected fields of `direction-a`:
  - `approveBranch("direction-a")` → status `approved`.
  - `previewMerge([{ branch_id: "direction-a", change_ids: ["headline"] }])` → `clean: true`; 1 operation (`UpdateNode`); merged preview headline `"Direction A headline"`, subtitle paint `{ kind: "none" }`, tokens `[]` (token-a and subtitle style not selected).
  - `mergeSelected(store, selection, expectedRevision: 1, "owner-1", "prop-ai11")` → revision `2`; store headline `"Direction A headline"`, subtitle paint `{ kind: "none" }`, tokens `[]`, node IDs `["frame-main","headline","subtitle"]`; branch statuses: `direction-a: merged`, `direction-b: draft`, `direction-c: draft`.
  - One `store.undo({ expected_revision: 2 })` → revision `3`, headline restored to `"Original headline"`.

## Próba negatywna — expected vs actual

**Expected:** a timeout of the second direction does not delete the others.

**Actual (`AI11 — keeps the two successful branches when the second direction times out`):**
- Successful branches `["fast-1","fast-3"]`; `failures: [{ direction_id: "slow-2", code: "TIMEOUT", message: "Direction timed out after 40ms." }]`.
- Abort event was delivered to `slow-2` (`aborted` = `["slow-2"]`).
- Board still lists `["fast-1","fast-3"]`; `getBranch("slow-2")` is `undefined`; both surviving branches share the snapshot base hash and revision `1`; base document unchanged.
- Budget split $300$ tokens / $30$ cents / $3$ operations per direction.

## Commands run and real output

```
$ pnpm --filter @layouthero/proposal lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/proposal test -- src/ai11.test.ts
 ✓ src/ai11.test.ts (2 tests) 419ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

## Limitations and open gates

- Directions are generated by caller-supplied async generators; real model integration is not part of this card and tests use deterministic in-memory generators only (OPEN).
- Budget is split deterministically and passed to each generator as an issued share; there is no live metering/enforcement of per-direction token or cost usage in `ExplorationBoard` (OPEN).
- Parallelism is Promise-based in one process; real worker/process isolation and cancellation of in-flight model calls are OPEN.
- UI for direction selection/approval is not implemented (model-level API only).
