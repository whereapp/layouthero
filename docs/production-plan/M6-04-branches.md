# LayoutHero — Branches and Exploration Comparison (M6-04)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-04)
"Immutable base, independent alternatives, compare and merge conflict resolution." V3 views: 38 Exploration board, 39 New exploration, 40 Compare directions, 41 Branch & merge, 42 Exploration details. Dependencies: M6-02 (done), M3-05 (done).

## Source of truth
`docs/production-plan/SCREENS.md` views 38–42 (reference definitions). This document references them; does not duplicate screen specs.

## 1. Immutable base
- `main` branch is the immutable base for released/reviewed content.
- No direct writes to `main`; all changes enter via branch + proposal + approval flow (M3-05/M3-06).
- Every proposal carries `baseRevision` and applies only if dependencies and current revision validate (M3-05).
- On conflict: refresh/rebase with explicit review; never silently replace the document (MASTER-DESIGN.md:57).
- Undo creates an inverse transaction; restore preserves previous history (SCREENS.md:28).

## 2. Independent alternatives (exploration directions)
- Each exploration direction is a separate branch off the immutable base (view 38).
- A direction includes: linked brief (M6-R-01), rationale, UX tradeoffs, variants, fixed requirements/tokens, budget (view 39).
- Directions respect fixed constraints or report violations (view 39 acceptance).
- Launch/generation only after review (view 39).
- Directions are independent: changes in one branch do not affect another until merged.

## 3. Compare directions (view 40)
- Compare content hierarchy, navigation, flows and screens across directions.
- Annotate differences; alignment key is the same requirement/state across directions (view 40 acceptance).
- Unequal screen coverage and stale revision are flagged as exceptions (view 40 exceptions).
- Comparison derives from actual operations/documents, not manually toggled scores (SCREENS.md:52 principle).

## 4. Branch & merge / conflict resolution (view 41)
- Select branch changes to merge; resolve conflicts/dependencies and preview merge (view 41).
- Merge affects exactly the reviewed set of operations; main history preserved (view 41 acceptance).
- Conflicting node edits and token collision are detected and require explicit resolution (view 41 exceptions).
- One-use approval with `expected_revision` + `operations_digest` + actor match (M3-06 `consumeApproval`).
- Revoked grants fail immediately on next tool call (M3-06).
- Stale conflict: rebase/refresh with explicit review before merge (M3-05).

## 5. Exploration details & decision (view 42)
- Read branch rationale, requirements, pros/cons and evidence; approve or archive (view 42).
- Missing rationale and stale evidence are exceptions (view 42 exceptions).
- Chosen branch decision is linked to the current brief and revision (view 42 acceptance).
- Approved branch merges via section 4 flow; archived branches remain accessible as history but do not affect main.

## 6. View-to-task mapping (M6-04)
| View | Screen | Owner task | Key acceptance |
|------|--------|------------|----------------|
| 38 | Exploration board | M6-04 | Main stays unchanged; direction includes rationale and UX tradeoffs |
| 39 | New exploration | M6-04 | Generated directions respect fixed constraints or report violations |
| 40 | Compare directions | M6-04 | Comparison aligns same requirement/state across directions |
| 41 | Branch & merge | M6-04 | Merge affects exactly reviewed operations; main history preserved |
| 42 | Exploration details | M6-04 | Chosen branch decision linked to current brief and revision |

## 7. Dependencies satisfied
- M6-02 (Product Map and screen inventory): done — provides frame/screen inventory for comparison targets
- M3-05 (Proposal diff and approved operations): done — provides diff, apply/reject, revision check

## 8. Known limitations
- Branch/merge is a specification artifact; no Git branch UI implemented in alpha (pre-alpha per AGENTS.md)
- Merge conflict resolution is document-operation level (M3-05), not VCS-level
- No real-time collaboration before revision correctness (PRODUCT.md:22 non-goal)

## 9. Signoff
- Immutable base defined: yes (section 1)
- Independent alternatives supported: yes (section 2)
- Compare directions defined: yes (section 3)
- Merge conflict resolution defined: yes (section 4)
- View-to-task mapping complete: yes (section 6)

Maintainer review required before M6-04 signoff (HANDOFF.md). Link one focused PR with task ID M6-04.

## Next (M6)
- M6-05 Prototype interactions and presentation (depends M6-02 — done)
- M6-06 Code component mapping and Git handoff (depends M4-06, M6-01 — both done)
