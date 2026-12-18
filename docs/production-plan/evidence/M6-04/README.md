# M6-04 — Branches and exploration comparison

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-04)
"Immutable base, independent alternatives, compare and merge conflict resolution." Dependencies: M6-02 (done), M3-05 (done).

## Deliverable
- `docs/production-plan/M6-04-branches.md` — branches/exploration spec with:
  - Immutable base: main unchanged, changes via branch + proposal + approval (M3-05/M3-06)
  - Independent alternatives: exploration directions with linked brief, rationale, UX tradeoffs, variants, fixed constraints, budget
  - Compare directions: content hierarchy, navigation, flows, screens; annotate differences; align same requirement/state
  - Branch & merge: conflict/dependency resolution, preview merge, exactly reviewed operations, main history preserved, one-use approval
  - Exploration details & decision: rationale, requirements, pros/cons, evidence; approve or archive; linked to current brief + revision
  - View-to-task mapping (38–42), dependencies satisfied, known limitations, signoff

## Source of truth
`docs/production-plan/SCREENS.md` views 38–42. Referenced, not duplicated.

## V3 views covered
- 38 Exploration board, 39 New exploration, 40 Compare directions, 41 Branch & merge, 42 Exploration details (all M6-04)

## Validation
- Reviewed against SCREENS.md, M6-01, M6-02, M3-05, M3-06, PRODUCT.md, BACKLOG.md, MASTER-DESIGN.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-04 signoff (HANDOFF.md). Link one focused PR with task ID M6-04.

## Next (M6)
- M6-05 Prototype interactions and presentation (depends M6-02 — done)
- M6-06 Code component mapping and Git handoff (depends M4-06, M6-01 — both done)
