# AI13 Evidence — Audyt przy edycji (incremental audit on edit)

- **Card:** AI13 · M4-01 · P1 · Alfa · **Wymaga:** warunków pakietu
- **Base SHA:** `23df5c7` (AI09, AI10, AI11 committed on top of `343392c`)
- **Scope implemented:** `createIncrementalAuditState`, `updateIncrementalAudit` and `mergeAuditOutcome` in `@layouthero/quality` reuse the existing quality rules (`auditDocument`/rule checks) with an optional scope filter (`RuleScopeFilter`). After a gesture ends, only changed frames and dependency scopes are recomputed:
  - changed page nodes → their root frames;
  - changed tokens → `token:<id>` plus frames/nodes whose `token_bindings` reference the token;
  - changed components → `component:<id>` plus frames whose nodes have `component_ref`;
  - top-level root changes → affected page and its top-level root siblings;
  - theme change → full recompute.
  Unaffected issues are reused, refreshed to the current revision/snapshot evidence, and merged. `TEXT_OVERLAP` issues now carry the computed `overlap` rectangle (`node_ids`, `x`, `y`, `width`, `height`).
- **Files:**
  - `packages/quality/src/types.ts` (`IssueOverlap`, `RuleScopeFilter`, optional `overlap` on `QualityIssue`)
  - `packages/quality/src/rules.ts` (optional scope filter on rule checks, `auditDocumentScoped`, overlap geometry on `TEXT_OVERLAP`)
  - `packages/quality/src/incremental-audit.ts`
  - `packages/quality/src/index.ts`
  - `packages/quality/src/ai13.test.ts`

## Test inputs (synthetic fixture + existing Forma fixture)

- `docs/production-plan/evidence/M2-01.03/forma-bad.json` parsed with `fromJson`, revision reset to 1 with the short header `"Forma"` and measured 390 px heights from `forma-bad.expected.json`: header `38.71875 px`, description `38.71875 px` at `y = 80`.
- Added unchanged second root frame `other-frame` with text nodes `other-text-a` and `other-text-b` overlapping at `x = 520/530`, `y = 20/25`.
- Gesture applied through `DocumentStore.applyBatch` (`UpdateNode` on `header`): text → `"Przedmioty, które zmieniają przestrzeń"`, geometry height → `77.4375` (measured wrapped 2-line header at 390 px from `forma-bad.expected.json`), revision 1 → 2. Description stays fixed at `y = 80`.
- Second test adds a color token `token-brand` and binds `header.token_bindings.fill = token-brand`, then applies `UpdateToken` value change through `DocumentStore.applyBatch` revision 1 → 2.
- No network.

## Odbiór — expected vs actual

**Expected:** extend the Forma header with a fixed description position; report both IDs and the intersection at 390 px; incremental result matches the full audit.

**Actual (`AI13 — extending the Forma header with fixed description reports both IDs and the 390 px intersection`):**
- Initial state revision `1`: no `TEXT_OVERLAP` involving `header`; the unrelated `other-text-a`/`other-text-b` collision is present.
- Gesture: `DocumentStore.applyBatch` ok, revision `2`.
- `updateIncrementalAudit` (initial state, revision 2 document):
  - `ok: true`, `full_recompute: false`, `change.node_ids: ["header"]`.
  - `recomputed_scopes` includes `frame:forma`, does **not** include `frame:other-frame`.
  - `recomputed_node_ids: ["description","forma","header"]`; `other-text-a` is not recomputed.
  - `reused_issue_count >= 1`.
- Reported warning: `ruleId: "TEXT_OVERLAP"`, `nodeIds: ["header","description"]`, `overlap: { node_ids: ["header","description"], x: 24, y: 80, width: 342, height: 21.4375 }`, `evidence.revision: 2`.
  - Intersection: header bottom `24 + 77.4375 = 101.4375`; overlap range `y = 80..101.4375`, height `21.4375`, width `342`.
- Merged issues equal a full `auditDocument` of the same revision: sorted issue signatures identical; `report.passed` equal; `revision: 2`.
- The unchanged `other-text-a`/`other-text-b` `TEXT_OVERLAP` warning is still present (reused).

**Token dependency test (`AI13 — runs changed token dependency frames and matches the full audit`):**
- `change.token_ids: ["token-brand"]`; `recomputed_scopes: ["frame:forma","token:token-brand"]`; `recomputed_node_ids: ["description","forma","header"]`; merged issues equal full audit.

## Próba negatywna — expected vs actual

**Expected:** a result from an older revision cannot remove a newer warning.

**Actual (`AI13 — rejects stale incremental updates and stale merged outcomes while keeping the new warning`):**
- Revision 2 state contains the `TEXT_OVERLAP` warning involving `header`; revision 1 initial state does not.
- `updateIncrementalAudit(newState, baseRevision1Document)` → `{ ok: false, code: "STALE_REVISION", message: "Audit result from revision 1 cannot replace newer state at revision 2." }`; returned `state` is the unchanged revision 2 state and still contains the `header`/`description` overlap warning.
- `mergeAuditOutcome(newState, initialStateRevision1)` → `{ ok: false, code: "STALE_REVISION" }`; returned state is the revision 2 state; the newer warning is still present; initial revision 1 state has no such warning.

## Commands run and real output

```
$ pnpm --filter @layouthero/quality lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/quality test -- src/ai13.test.ts
 ✓ src/ai13.test.ts (3 tests) 470ms
   ✓ AI13 — incremental audit on edit (2)
     ✓ extending the Forma header with fixed description reports both IDs and the 390 px intersection 413ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

## Limitations and open gates

- Incremental rules run on TS node geometry; the measured 390 px text box in the test comes from the existing verified M2-01.03 fixture. Live integration with the WASM/native layout projection and gesture-end event in the editor is OPEN.
- Rule checks still walk scoped nodes; this is scoped rule evaluation, not a sparse incremental layout.
- UI presentation/highlighting of incremental warnings is not implemented (model-level API only, OPEN).
