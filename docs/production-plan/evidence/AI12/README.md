# AI12 Evidence — Wielu agentów (multiple agents)

- **Card:** AI12 · M6-11 · P2 · Beta · **Wymaga:** AI11, AI04
- **Base SHA:** `92159c2`
- **Scope implemented:** `MultiAgentCoordinator` assigns each agent a separate area (`frame_ids`/`node_ids`/`token_ids` expanded from the shared snapshot) and an allowed tool set (`read`, `propose`, `apply`, `write_nodes`, `write_tokens`, `write_components`, `write_pages`), and enforces both with AI06 operation validation (`validateOperationBatch`). All agents share one `SharedBudgetLedger` limit priced with AI04 `computeTaskCost`/`createPriceTable`; reservations are committed atomically before the generator runs, unknown rates fail closed (`BUDGET_UNPRICED`), and the approved total is reported with `all_within_limit`. Agent branches are created on the AI11 `ExplorationBoard` from one snapshot (`base_revision`/`base_hash`) and compared. Field-level conflicts on the same target/field require an explicit `resolveConflict`; `applyResolved` refuses to write while any conflict is unresolved and writes survivors through `ProposalEngine`/`DocumentStore` (`applyBatch`) with stable IDs, undo and redo.
- **Files:**
  - `packages/proposal/src/multi-agent.ts`
  - `packages/proposal/src/index.ts`
  - `packages/proposal/src/ai12.test.ts`
  - `packages/proposal/package.json` (`@layouthero/provider` workspace dependency)
  - `pnpm-lock.yaml` (workspace link only)

## Test inputs (synthetic, no network, no real provider)

- Document `doc-1` revision 1, page `page-1`, root frame `frame-main` with text nodes `headline` (`"Original headline"`) and `subtitle` (`"Original subtitle"`).
- Configured AI04 price table `configured-table-ai12` (`currency: "CONFIG-UNITS"`, `effective_date: "2026-12-19"`, `rate_source: "configuration"`, `is_real_world_price: false`): `local-1/model-a` input 60 per 1M tokens, cached 30, output 120, tool 1.
- Shared limit `100` CONFIG-UNITS. Agent tasks use `provider_id: "local-1"`, `model: "model-a"`; scenario 1 `reserved_usage: { input_tokens: 1_000_000 }` = 60 units per task; scenario 2 `{ input_tokens: 500_000 }` = 30 units per task.
- Generators are deterministic in-memory functions returning `UpdateNode` text edits.

## Odbiór — expected vs actual

**Expected:** two tasks reserve cost in parallel; the approved total does not exceed the shared limit.

**Actual (`AI12 — two parallel tasks reserve cost and the approved total never exceeds the limit`):**
- Scenario 1 (two tasks × 60 units, limit 100): both tasks start with `Promise.all`; ledger entries `[reservation_id: resv-1, agent-a, approved, 60]`, `[resv-2, agent-b, rejected, 60, error_code: SHARED_BUDGET_EXCEEDED]`; only `agent-a` generator invoked (`invoked = ["agent-a"]`); outcomes `[["agent-a","completed"],["agent-b","budget_rejected"]]`; `budget.limit: 100`, `approved_total: 60`, `remaining: 40`, `all_within_limit: true`; 1 branch (`agent-a`, base revision 1).
- Scenario 2 (two tasks × 30 units, limit 100, generators wait on a barrier that releases only when both have started): `parallelInvoked = ["agent-c","agent-d"]`; both outcomes `completed`; both entries `approved`; `approved_total: 60` (≤ 100), `all_within_limit: true`; 2 branches with 2 distinct branch IDs and 1 shared `base_hash`; `conflicts: []`.

## Próba negatywna — expected vs actual

**Expected:** changing the same field requires resolution instead of last-write-wins.

**Actual (`AI12 — refuses to apply unresolved conflicting fields and applies only an explicit resolution with undo/redo`):**
- `agent-a` (`area-a`: `headline`) sets headline text to `"Agent A headline"`; `agent-b` (`area-b`: `headline`, `subtitle`) sets headline text to `"Agent B headline"` and subtitle to `"Agent B subtitle"`.
- Run result: 1 conflict `id: "conflict-node:headline.text"`, `field_key: "node:headline.text"`, `target_id: "headline"`, `field: "text"`, `agents: ["agent-a","agent-b"]`, values recorded per agent.
- `applyResolved(store, { expected_revision: 1, proposal_id: "prop-ai12" })` before resolution → `ok: false`, `code: "UNRESOLVED_CONFLICTS"`, `details.conflict_ids: ["conflict-node:headline.text"]`; store revision stays `1`; headline `"Original headline"`, subtitle `"Original subtitle"`.
- `resolveConflict(conflictId, { agent_id: "agent-x" })` → `INVALID_RESOLUTION`; `resolveConflict(conflictId, { agent_id: "agent-a" })` → `{ ok: true, conflict_id, resolved_agent_id: "agent-a" }`.
- `applyResolved` after resolution: `ok: true`, `proposal_id: "prop-ai12"`, `revision: 2`, `applied_operation_count: 2`, `dropped_operations: [{ agent_id: "agent-b", index: 0, conflict_id: "conflict-node:headline.text" }]`; headline is `"Agent A headline"` (not the later `agent-b` write) and subtitle is `"Agent B subtitle"`.
- One `store.undo({ expected_revision: 2 })` → headline `"Original headline"`, subtitle `"Original subtitle"`; `store.redo({ expected_revision: 3 })` → headline `"Agent A headline"`, subtitle `"Agent B subtitle"`.

Additional guard test (`AI12 — rejects operations outside the assigned area or outside the allowed tool set`):
- Task with `only-subtitle` area editing `headline` → status `rejected`, code `AREA_VIOLATION`.
- Task with `write_tokens` tool editing a node → status `rejected`, code `TOOL_NOT_ALLOWED`.
- No branches created; both reservations released; `approved_total: 0`.

## Commands run and real output

```
$ pnpm --filter @layouthero/proposal lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/proposal test -- src/ai12.test.ts
 ✓ src/ai12.test.ts (3 tests) 91ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

Full package run also executed: `ai12.test.ts` passed; `src/c3-03.test.ts` (unrelated, pre-existing) failed with `ENOENT` for missing `target/wasm32-unknown-unknown/release/lh_adapter.wasm` because the Rust/WASM artifact is not built in this environment (40 other tests passed).

## Limitations and open gates

- Agents are deterministic caller-supplied async generators in one process; real model calls, provider streaming and worker/process isolation are not wired here (OPEN).
- Reservations are priced from projected usage through AI04 (`computeTaskCost`) and committed before generation; actual post-run usage is not settled against the reservation and no live meter is attached to generators (OPEN).
- Conflict detection covers same-target/same-field operation values; semantic conflicts across different fields or cross-node invariants are not detected (OPEN). Resolution supports choosing one agent's value; a custom merged value is not implemented (OPEN).
- No UI for assigning areas/tools, approving reservations, resolving conflicts or reviewing branches is implemented (model-level API only). Maintainer sign-off for M6-11 remains OPEN.
