# AI07 Evidence — Zależności propozycji (proposal dependencies)

- **Card:** AI07 · M3-05 · P0 · Alfa · **Wymaga:** AI06
- **Base SHA:** `65236f3`
- **Scope implemented:** `buildProposalDependencyGraph` links creation of token, component and instance (plus node/page targets and token bindings) into a selection graph with edges and requirements; missing IDs and cycles reject the whole batch; `evaluateProposalSelection` marks dependent operations unavailable when a prerequisite is unchecked while keeping independent operations approvable; approval goes through the existing `ProposalEngine`/`DocumentStore` validated command API with undo/redo and stable IDs.
- **Files:**
  - `packages/proposal/src/dependency-graph.ts`
  - `packages/proposal/src/index.ts`
  - `packages/proposal/src/ai07.test.ts`

## Test inputs (synthetic, no network)

- Document `doc-1` revision 1: page `page-1`, root frame `frame-main`, text node `headline` text `"Original public headline"`.
- Operations:
  1. `cmd-0` `CreateToken` token `token-brand` (color).
  2. `cmd-1` `CreateComponent` component `comp-card` whose node uses `token_bindings.fill = token-brand`.
  3. `cmd-2` `CreateInstance` instance `inst-card-1` referencing `comp-card`, parent `frame-main`, page `page-1`.
  4. `cmd-3` `UpdateNode` headline text → `"Approved public headline"` (independent).
- Existing IDs supplied by `collectExistingIds(doc)`.

## Odbiór — expected vs actual

**Expected:** uncheck the token and show unavailable dependent operations; the independent text can be approved.

**Actual:**
- Graph (`AI07 — dependency graph of token, component and instance`):
  - nodes `["cmd-0", "cmd-1", "cmd-2", "cmd-3"]`; `cmd-0` creates `token:token-brand` with no dependencies.
  - `cmd-1` depends on `["cmd-0"]` (requires token `token-brand` via `cmd-0`).
  - `cmd-2` depends on `["cmd-1"]` (requires component `comp-card` via `cmd-1`; existing parent `frame-main` satisfied).
  - `cmd-3` depends on `[]`; requires existing node `headline`.
  - edges include `cmd-1 → cmd-0` (`object_kind: token`) and `cmd-2 → cmd-1` (`object_kind: component`).
- All selected → `available: ["cmd-0","cmd-1","cmd-2","cmd-3"]`, `unavailable: []`, `operations.length: 4`, `can_approve: true`.
- Token `cmd-0` unchecked (selected `cmd-1,cmd-2,cmd-3`):
  - `available: ["cmd-3"]`; `unselected: ["cmd-0"]`.
  - `cmd-1` unavailable: `reason: DEPENDS_ON_UNSELECTED`, `blocked_by: [{ node_id: "cmd-0", kind: "CreateToken", target_id: "token-brand" }]`.
  - `cmd-2` unavailable: `reason: DEPENDS_ON_UNSELECTED`, `blocked_by[0]` = `cmd-1` (`CreateComponent`).
  - `operations` = only `UpdateNode` on `headline`; `can_approve: true`.
- Approve + undo (`AI07 — approves the independent text…`):
  - `ProposalEngine.createProposal` accepts the 1 available operation (`prop-ai07`); `applyProposal` bumps revision 1 → 2; headline text becomes `"Approved public headline"`; no token, component or instance is created; node IDs stay `["frame-main", "headline"]`.
  - `undoProposal` bumps revision 2 → 3; proposal status `superseded`; headline text restored to `"Original public headline"`.

## Próba negatywna — expected vs actual

**Expected:** a cycle or missing ID blocks the selected set.

**Actual:**
- Missing ID (`AI07 — blocks a missing component ID`):
  - `CreateInstance` referencing `comp-missing` → `ok: false`, `error.code: MISSING_DEPENDENCY`, `missing: [{ node_id: "cmd-0", index: 0, kind: "component", missing_id: "comp-missing" }]`, message includes `comp-missing`.
  - No proposal created; `DocumentStore` stays at revision 1 with nodes `["frame-main", "headline"]`.
- Cycle (`AI07 — blocks a dependency cycle between aliased tokens`):
  - `CreateToken token-a alias token-b` + `CreateToken token-b alias token-a` → `ok: false`, `error.code: CYCLE_DETECTED`, `cycle` contains `cmd-0` and `cmd-1` and starts/ends with the same node; message includes `cycle`.

## Commands run and real output

```
$ pnpm --filter @layouthero/proposal lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/proposal test -- src/ai07.test.ts
 ✓ src/ai07.test.ts (4 tests)
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

`packages/proposal/src/ai07.test.ts`: 4 tests passed.

Note: the full `@layouthero/proposal` suite at base has 1 pre-existing failure (`c3-03.test.ts` requires `target/wasm32-unknown-unknown/release/lh_adapter.wasm`, not built in this worktree). `ai07.test.ts` was run in isolation and passes.

## Limitations and open gates

- The graph models operation-level dependencies for token/component/instance/node/page creation and references covered by `describeOperation`; deeper component patch/variant dependency analysis is not implemented.
- UI selection checkboxes/graph view is not implemented; only model-level graph + evaluation API exists (OPEN).
- Full dependency validation still defers semantic checks to `DocumentStore.applyBatch`; unchecking operations removes them before proposing.
