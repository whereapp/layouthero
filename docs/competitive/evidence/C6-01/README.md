# C6-01 — Structured brief and Product Map

Status: automated gate complete. No tag, release, or beta claim is made.

## Scope

- Stable requirement, flow, screen, state and action graph (`schema: layouthero-brief-v1`).
- Editable requirement title and acceptance criteria; stable IDs survive edits.
- Decision memory: active and superseded decisions, rationale, `supersededBy`, dependent requirements marked for review.
- Orphan/cycle validation: duplicate IDs, orphan references, unmapped requirements, dangling transitions, traceability mismatches, action cycles, requirement dependency cycles, missing frame links.
- Product Map links screens to real project frames; a deleted frame is flagged and repair relinks or clears the link.
- K01 coverage summary for critical states and critical actions.

## Code

- `packages/core/src/brief.ts` — types, `createStarterBrief`, validation, rename/acceptance/decision/frame/action helpers, `validateBriefGraph`, `currentAcceptedDecisions`.
- `packages/core/src/index.ts` — exports.
- `apps/web/src/routes/Plan.tsx` — `/plan` brief and Product Map editor with local-storage persistence per project.
- `apps/web/src/index.css` — responsive brief/map styles.
- Tests: `packages/core/src/brief.test.ts` (8), `packages/core/src/c6-01.test.ts` (1), `apps/web/src/routes/planBrief.test.tsx` (5).

## Six-brief comparison (K01)

`packages/core/src/c6-01.test.ts` maps the six frozen pilot briefs from `docs/competitive/benchmark-corpus.json` (F01-1…F06-1) into graph fixtures under `fixtures/`, checks them against the corpus oracle (state/action ID sets match) and writes `comparison.json`:

- 6/6 fixtures valid; all oracle-match.
- 19 requirements, 36 states, 18 actions.
- 42/42 critical pairs mapped = 100% critical coverage.
- 0 orphan references, 0 cycles, 0 dangling transitions, 0 traceability mismatches.

## UI evidence

`node docs/competitive/evidence/C6-01/ui.mjs` (after `pnpm --filter web run build`) runs offline Chromium against `apps/web/dist`:

- `ui-report.json` → `ok: true`, zero blocked external requests, zero page/console errors.
- Stable ID `req-1` survives rename; acceptance empty shows inline error and `EMPTY_ACCEPTANCE`; restoring clears it.
- Decision supersede keeps old `dec-1` as `superseded`, adds active `dec-2`, marks both requirements for review; resolving `req-1` clears only its marker.
- Missing frame `missing-frame-c601` detected as `MISSING_FRAME` and repaired through the UI to a real frame.
- Self-loop action added via UI reports `ACTION_CYCLE`.
- Edits persist after reload.
- Screenshots: `screenshots/ui-01-plan.png`, `ui-02-decisions.png`, `ui-03-missing-frame.png`, `ui-04-cycle.png`.

## Known limits

- Brief is stored per project in local storage; it is not yet exported with the `.lhproj` archive or sent in MCP/agent context (C6-01 scope is graph/UI evidence).
- Brief is in Polish UI copy; core types and fixture IDs are language-neutral.
- The six comparison fixtures cover pilot briefs only; holdout briefs remain for the benchmark slice.
- Human/product review of brief wording is still open.
