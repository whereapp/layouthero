# AI09 Evidence — Pamięć decyzji (decision memory)

- **Card:** AI09 · M6-11 · P1 · Beta · **Wymaga:** AI02
- **Base SHA:** `343392c`
- **Scope implemented:** `DecisionMemory` indexes only approved decisions (`status: "accepted"`, non-empty `approved_by`), each with stable ID, explicit scope (`document_id`, targets, optional token/node/requirement IDs and fields) and non-negative integer `project_revision`. A replacement decision supersedes the previous one and invalidates the suggestion cache. `deleteDecision` removes a decision from the active index, superseded history and cache; cached suggestions are cleared on every mutation. `suggest` returns citations containing decision ID, decision text, scope and project revision.
- **Files:**
  - `packages/task-composer/src/decision-memory.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai09.test.ts`

## Test inputs (synthetic, no network)

- Document `doc-1`, project `proj-1`, token `token-brand`, target `brand_color`.
- Decision 1: `dec-brand-1`, `project_revision: 1`, decision `"Brand color is #0F9D8A (teal)."`, scope targets `["brand_color","token:token-brand"]`, `token_ids: ["token-brand"]`, `fields: ["color"]`, approved by `owner-1` at `2026-12-19T00:00:01Z`.
- Decision 2 (replaces `dec-brand-1`): `dec-brand-2`, `project_revision: 2`, decision `"Brand color is #1D4ED8 (blue)."`, approved by `owner-1` at `2026-12-19T00:00:02Z`, same scope.
- Query for both runs: `{ document_id: "doc-1", targets: ["brand_color"], text: "Suggest a brand color" }`.

## Odbiór — expected vs actual

**Expected:** after replacing the brand colour, the new suggestion cites the current decision. Fixture: two runs.

**Actual (`AI09 — after replacing the brand colour the new suggestion cites the current decision (two runs)`):**

Run 1 and Run 2 return identical summaries (`runOne === runTwo`):

| Run step | Cited IDs | Project revision | Suggestion contains |
|---|---|---|---|
| First suggestion (before replacement) | `["dec-brand-1"]` | 1 | `dec-brand-1`, `#0F9D8A` |
| Cached repeat of first query | `["dec-brand-1"]` | 1 | cache hit `true` |
| Suggestion after replacement (cache invalidated) | `["dec-brand-2"]` | 2 | `dec-brand-2`, `#1D4ED8`; does **not** contain `dec-brand-1` or `#0F9D8A` |

- First suggestion `cache_hit: false`; repeat `cache_hit: true`.
- After replacement: active decisions `["dec-brand-2"]`; superseded history `["dec-brand-1"]` (`status: "superseded"`, `superseded_by: "dec-brand-2"`).
- Index entries for the brand target/token: `target:doc-1:brand_color=>dec-brand-2`, `token:token-brand=>dec-brand-2`.
- Second suggestion after replacement has `cache_hit: false` (cache was cleared by the replacement).

Additional guard test (`AI09 — indexes only approved decisions with id, scope and project revision`):
- `status: "draft"` → `DECISION_NOT_APPROVED`, not indexed.
- empty targets → `INVALID_SCOPE`.
- `project_revision: -1` → `INVALID_REVISION`.
- empty `approved_by` → `DECISION_NOT_APPROVED`.
- a query for `doc-2` cites nothing (`No approved decision matches…`).

## Próba negatywna — expected vs actual

**Expected:** a deleted decision disappears from the index and cache as well.

**Actual (`AI09 — deleted decision disappears from the active index and invalidates cached suggestions`):**
- Before delete: suggestion cites `dec-brand-new`; `snapshot().cache_entries === 1`.
- `deleteDecision("dec-brand-new")` returns `{ ok: true, deleted_id: "dec-brand-new", removed_from_index: true, removed_from_history: true, cache_cleared: true }`.
- After delete: `active_decisions: []`, `cache_entries: 0`, `index_entries: []`; serialized snapshot does **not** contain `dec-brand-new`, `#1D4ED8`, or a dangling `superseded_by` link to the deleted decision.
- Next suggestion: `cache_hit: false`, `cited_decisions: []`, text contains `No approved decision` and neither `dec-brand-new` nor `#1D4ED8`.
- Second delete returns `{ ok: false, error: { code: "DECISION_NOT_FOUND" } }`.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/task-composer test -- src/ai09.test.ts
 ✓ src/ai09.test.ts (3 tests) 63ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

## Limitations and open gates

- Decision memory is in memory in `@layouthero/task-composer`; persistence across restarts and UI for approving/rejecting decisions are not implemented (OPEN).
- Suggestion matching is deterministic scope/target/text matching, not semantic search or embeddings; generation of actual design edits from a suggestion is not wired here (OPEN).
- Only synchronous tests with synthetic data; no model calls and no network.
