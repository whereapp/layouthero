# AI14 Evidence — Bezpieczna korekta (safe correction)

- **Card:** AI14 · M4-01 · P1 · Alfa · **Wymaga:** warunków pakietu
- **Base SHA:** `5472a98` (AI13 committed)
- **Scope implemented:** `proposeSafeCorrection` and `applySafeCorrection` in `@layouthero/quality`, reusing AI13 `TEXT_OVERLAP` issues with overlap geometry:
  - shift strategy: moves the lower colliding text node below the upper node bottom + gap (default 12 px); never reduces font size and never changes text;
  - with an optional layout projector, computes the required lower top as the maximum over widths 320, 390, 768, 1440 px;
  - verifies after the shift that the target collision is resolved and no new collisions appear at any checked width;
  - a locked node or locked parent layer returns `LOCKED_LAYER`, an explicit manual step with target `y`, and zero operations (no node changed);
  - applying uses one validated `DocumentStore.applyBatch`, so one `store.undo` reverts it.
- **Files:**
  - `packages/quality/src/safe-correction.ts`
  - `packages/quality/src/index.ts`
  - `packages/quality/src/ai14.test.ts`

## Test inputs (existing verified Forma fixture and font metrics)

- `docs/production-plan/evidence/M2-01.03/forma-bad.json` raw fixture parsed with `fromJson`; verified 390 px box sizes from `forma-bad.expected.json` applied: header `x=24, y=24, width=342, height=77.4375`; description `x=24, y=80, width=342, height=38.71875`.
- `docs/production-plan/evidence/M2-01.03/font-metrics.json`: line heights `38.71875` (32 px) and `19.359375` (16 px); line counts per width: both texts 3 lines at 320 px, 2 lines at 390 px, 1 line at 768, 1024 and 1440 px.
- Deterministic projector in the test uses those verified line counts to project header/description boxes at 320, 390, 768 and 1440 px.
- No network; no invented measurements.

## Odbiór — expected vs actual

**Expected:** after accepting the correction check 320, 390, 768 and 1440 px; no new collisions; one undo. Four image pairs (`Cztery pary obrazów`) are an evidence gate of the card; they were not rendered in this environment and stay OPEN (see Limitations).

**Actual (`AI14 — accepts a shift correction and checks 320, 390, 768 and 1440 px with no new collisions and one undo`):**
- Detected issue: `TEXT_OVERLAP` on `["header","description"]`, overlap `{ x: 24, y: 80, width: 342, height: 21.4375 }`.
- Proposal: `strategy: "shift"`, `gap: 12`, one operation `UpdateNode description` with geometry `y = 152.15625`; no `text` patch.
  - Target y: max over widths of upper bottom + 12 = at 320 px `24 + 3 × 38.71875 + 12 = 152.15625` (at 390 px `24 + 2 × 38.71875 + 12 = 113.4375`). At 390 px the description moves from `y = 80` to `y = 152.15625`.
- `change_summary`: `moved_node_id: "description"`, `from_y: 80`, `to_y: 152.15625`, `other_nodes_changed: []`, `text_changes: 0`, `font_size_before: 32`, `font_size_after: 32`, `font_size_unchanged: true`, `no_text_shrink: true`.
- Checks at 320, 390, 768, 1440 px: all `checked: true`, `projection: "projected"`, `target_resolved: true`, `collisions: []`, `new_collisions: []`, `passed: true`; `no_new_collisions: true`.
- Apply: `applySafeCorrection` revision `1 → 2`, `changed_ids: ["description"]`; header remains `{ x: 24, y: 24, width: 342, height: 77.4375 }` with header text and font size 32 unchanged; description text and font size 16 unchanged.
- After apply: `auditDocument` has no `TEXT_OVERLAP` issues; projected boxes at all four widths have no collision and description top >= header bottom + 12.
- One undo (`store.undo({ expected_revision: 2 })`): `ok: true`; nodes equal the base revision-1 nodes (`canonicalJson`); `TEXT_OVERLAP` overlap is `{ x: 24, y: 80, width: 342, height: 21.4375 }` again.

## Próba negatywna — expected vs actual

**Expected:** on a locked layer return a manual step and do not change the other layers.

**Actual (`AI14 — returns a manual step for a locked layer and leaves every layer unchanged`):**
- With `description.locked = true`: `ok: false`, `code: "LOCKED_LAYER"`, `operations: []`, `locked_ids: ["description"]`, `manual_step: { code: "LOCKED_LAYER", node_ids: ["header","description"], locked_ids: ["description"], target_y: 152.15625, instructions: "Unlock layer description ... move \"description\" to y = 152.15625 ... No other layer was changed." }`.
- Whole document snapshot (`canonicalJson`) unchanged; description geometry still `{ x: 24, y: 80, width: 342, height: 38.71875 }`.
- With parent frame `forma.locked = true`: `ok: false`, `code: "LOCKED_LAYER"`, `operations: []`, `locked_ids: ["forma"]`, manual step mentions unlocking `forma`; document snapshot unchanged; description `y = 80`, header `y = 24, height = 77.4375`.

## Commands run and real output

```
$ pnpm --filter @layouthero/quality lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/quality test -- src/ai14.test.ts
 ✓ src/ai14.test.ts (2 tests) 238ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

## Limitations and open gates

- **Four image pairs (`Cztery pary obrazów`) are OPEN:** no before/after PNG pairs at 320, 390, 768 and 1440 px were rendered or visually inspected. The test verifies numeric projected boxes using the existing verified Forma font metrics; visual rendering/parity evidence must be produced in the renderer pipeline before claiming the image gate.
- The projector is injected by the caller; the test supplies a deterministic projector based on the verified M2-01.03 font metrics. Wiring the live WASM/native layout engine as the default projector and editor confirmation UI for the manual step are OPEN.
- Only the `shift` strategy is implemented and tested; flow correction is not implemented (represented in the schema type only, not claimed).
