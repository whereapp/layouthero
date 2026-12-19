# AI10 Evidence — Konflikt z briefem (brief conflict before generation)

- **Card:** AI10 · M6-11 · P1 · Beta · **Wymaga:** AI09
- **Base SHA:** `03f55ce` (AI09 committed on top of `343392c`)
- **Scope implemented:** `checkRequestAgainstBrief` compares a request with the structured brief and the AI09 decision memory before generation. When the request asks to remove a CTA and a required (`must`) requirement that mentions CTA/button/action is backed by an accepted decision, it reports the conflicting requirement ID/title/acceptance, a decision trace, and a compliant variant that keeps the required CTA (relabel/restyle or add a secondary action). `guardBriefConflict` blocks generation when a conflict exists. The check is read-only (`operations: []`); without an accepted decision it reports `NO_ACCEPTED_DECISION` and leaves the document unchanged.
- **Files:**
  - `packages/task-composer/src/brief-conflict.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai10.test.ts`

## Test inputs (synthetic, no network)

- Brief `AI10 brief fixture`: requirement `req-cta` (`priority: "must"`, title `"Required primary CTA"`, acceptance `"The landing page shows a visible CTA button labelled Start."`, `decisionIds: ["dec-cta"]`, `actionIds: ["act-cta"]`); action `act-cta` `"Start — primary CTA"`; non-required requirement `req-copy` (`priority: "should"`).
- Decision memory: approved decision `dec-cta` (`project_revision: 2`, scope targets `["cta","requirement:req-cta"]`, `requirement_ids: ["req-cta"]`, approved by `owner-1` at `2026-12-19T00:00:01Z`).
- Document `doc-1` revision 1 with one text node `headline`; `DocumentStore` default actor `owner-1`.
- Requests:
  - conflicting: `"Remove the CTA button from the landing page."` / `"Delete the primary CTA from the landing page."`
  - non-conflicting: `"Increase the headline spacing by 8 px."`
  - negative: same conflicting request with an empty decision memory.

## Odbiór — expected vs actual

**Expected:** the command to remove the required CTA points to the requirement and proposes a compliant variant.

**Actual (`AI10 — removing a required CTA points to the requirement and proposes a compliant variant`):**
- `schema: layouthero.brief-conflict.v1`; `conflict: true`; `conflict_kind: REMOVES_REQUIRED_REQUIREMENT`; `decision_available: true`; `generation_allowed: false`; `operations: []`.
- `requirement: { id: "req-cta", title: "Required primary CTA", priority: "must", decision_ids: ["dec-cta"], action_ids: ["act-cta"], action_texts: ["Start — primary CTA"], acceptance: "The landing page shows a visible CTA button labelled Start." }`.
- `explanation` contains `req-cta`, `dec-cta` and `project revision 2`.
- `compliant_variant: { strategy: "keep_required_cta", preserved_requirement_id: "req-cta", preserved_action_ids: ["act-cta"] }`; `description` contains the requirement title and acceptance text; `proposed_request` keeps the required CTA and asks to change label/style plus add a secondary action.
- `decision_trace: [{ decision_id: "dec-cta", project_revision: 2, scope_targets: ["cta","requirement:req-cta"], status: "accepted", accepted: true, cited_for_requirement: "req-cta" }]`.
- `guardBriefConflict` with request `"Delete the primary CTA from the landing page."` returns `blocked: true`; the generator spy was **not called**.
- Document store before/after: revision `1`, canonical hash unchanged.

**Non-conflicting request (additional test):** `conflict: false`, `generation_allowed: true`, `reason: NO_CTA_REMOVAL`, `operations: []`; `guardBriefConflict` calls the generator once (`value: "proposal-ok"`) and the store stays at revision 1 with the same hash.

## Próba negatywna — expected vs actual

**Expected:** without a decision, the document stays unchanged.

**Actual (`AI10 — no decision leaves the document unchanged`):**
- Empty decision memory + request `"Remove the CTA button from the landing page."`:
  - `decision_available: false`, `conflict: false`, `generation_allowed: true`, `reason: NO_ACCEPTED_DECISION`, `operations: []`.
  - `requirement` and `compliant_variant` are `undefined`.
  - `decision_trace: [{ decision_id: "dec-cta", project_revision: null, scope_targets: [], status: "missing", accepted: false, cited_for_requirement: "req-cta" }]` (the brief reference is shown as missing, not as an accepted decision).
- `DocumentStore` revision `1` and canonical document hash are unchanged.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/task-composer test -- src/ai10.test.ts
 ✓ src/ai10.test.ts (3 tests) 36ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

## Limitations and open gates

- Intent detection is a documented multilingual regex set for removal intent + CTA targets; other contradiction kinds (for example removing accessibility requirements or changing a locked flow) are not implemented (OPEN).
- Detection is model- and language-independent pre-generation checking; wiring it into a live model generation pipeline and showing the banner in the editor UI is not implemented (OPEN).
- The compliant variant is a textual proposal (label/style change or secondary action); it does not generate executable edit operations by itself.
