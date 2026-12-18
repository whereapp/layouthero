# M6-06 — Code component mapping and Git handoff

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-06)
"Map stable IDs to verified components; diff/target approval before PR; no overwrite." Dependencies: M4-06 (done), M6-01 (done).

## Deliverable
- `docs/production-plan/M6-06-git-handoff.md` — component mapping/Git handoff spec with:
  - Component mapping: stable design ID → repository path/export/props; validate source with read permission (M3-06); mapping has commit/ref and validation status; never rewrites repository automatically
  - Git & delivery checklist: review proposed files, target branch, tests and unresolved checks; authorize Git actions; only explicitly approved changes pushed; PR status verified or reported failed
  - Handoff flow: M4-06 exports actual files → M6-06 maps to stable IDs → diff/target approval before PR
  - View-to-task mapping (63–65), dependencies satisfied, known limitations, signoff

## Source of truth
`docs/production-plan/SCREENS.md` views 63–65. Referenced, not duplicated.

## V3 views covered
- 63 Component mapping, 65 Git & delivery checklist (both M6-06)

## Validation
- Reviewed against SCREENS.md, M4-06, M6-01, M3-06, HANDOFF.md, PRODUCT.md, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-06 signoff (HANDOFF.md). Link one focused PR with task ID M6-06.

## Next (M6)
- M6-07 Host plugins and local bridge (depends M4-04, M3-08, M5-03 — all done)
- M6-08 Collaboration ADR and hosted auth (depends M5-05 — done)
