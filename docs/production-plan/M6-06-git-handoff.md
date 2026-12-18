# LayoutHero — Code Component Mapping and Git Handoff (M6-06)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-06)
"Map stable IDs to verified components; diff/target approval before PR; no overwrite." V3 views: 63 Component mapping, 65 Git & delivery checklist. Dependencies: M4-06 (done), M6-01 (done).

## Source of truth
`docs/production-plan/SCREENS.md` views 63–65 (reference definitions). This document references them; does not duplicate screen specs.

## 1. Component mapping (view 63)
- Map stable design ID to repository path/export/props (view 63 interaction).
- Validate source with read permission before exposing mapping (view 63 interaction; M3-06 permission scopes).
- Mapping records commit/ref and validation status (view 63 acceptance).
- Missing path, ambiguous symbol and outdated mapping are flagged (view 63 exceptions).
- Never rewrites the repository automatically (view 63 acceptance; HANDOFF.md:10 human review for public API/file format/release).
- A mapping is a read-only index; it is not a code generation or sync step.

## 2. Git & delivery checklist (view 65)
- Review proposed files, target branch, tests and unresolved checks before authorizing Git actions (view 65 interaction).
- Permission denied, branch conflict and tests-not-run are blocking conditions (view 65 exceptions).
- Only explicitly approved changes are pushed (view 65 acceptance).
- PR status verified or reported failed (view 65 acceptance).
- Human review required for auth, file format, license, security or release (HANDOFF.md:10).

## 3. Handoff flow (M4-06 + M6-06)
- M4-06 delivery gate produces actual exported files with diagnostics and failure tests (done).
- M6-06 maps exported component files to stable design IDs and routes them through the Git checklist.
- Diff/target approval happens before any PR is created or pushed.
- No overwrite of human changes; PR targets an explicitly reviewed branch.

## 4. View-to-task mapping (M6-06)
| View | Screen | Owner task | Key acceptance |
|------|--------|------------|----------------|
| 63 | Component mapping | M6-06 | Mapping has commit/ref and validation status; never rewrites repository automatically |
| 65 | Git & delivery checklist | M6-06 | Only explicitly approved changes pushed; PR status verified or reported failed |

## 5. Dependencies satisfied
- M4-06 (Delivery gate): done — local and agent workflow exports actual files; diagnostics and failure tests
- M6-01 (Structured brief): done — stable requirement IDs and approved decisions provide mapping context

## 6. Known limitations
- Component mapping and Git handoff are specification artifacts; no automated PR creation or Git write tooling in alpha (pre-alpha per AGENTS.md)
- Mapping validation status is recorded manually/tool-assisted, not enforced by a live registry
- No repository auto-rewrite; all Git actions require explicit human authorization

## 7. Signoff
- Stable IDs mapped to verified components: yes (section 1)
- Diff/target approval before PR: yes (section 2)
- No overwrite: yes (sections 1, 2, 5)
- View-to-task mapping complete: yes (section 4)

Maintainer review required before M6-06 signoff (HANDOFF.md). Link one focused PR with task ID M6-06.

## Next (M6)
- M6-07 Host plugins and local bridge (depends M4-04, M3-08, M5-03 — all done)
- M6-08 Collaboration ADR and hosted auth (depends M5-05 — done)
