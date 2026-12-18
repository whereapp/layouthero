# M6-07 — Host plugins and local bridge

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-07)
"Documented supported host subset, permission and round-trip tests; bridge authenticated." Dependencies: M4-04 (done), M3-08 (done), M5-03 (done).

## Deliverable
- `docs/production-plan/M6-07-plugins.md` — host plugins/local bridge spec with:
  - Supported host subset (documented table; [TBD] entries await maintainer)
  - Bridge installation via trusted path; inspect version, permissions and compatibility
  - Bridge uses authenticated local channel; unsupported conversions reported
  - Permission model (M3-06 scoped permissions, M3-05/M3-06 read/propose/apply)
  - Round-trip tests per supported host; unsupported conversions as diagnostics
  - View-to-task mapping (60), dependencies satisfied (M4-04, M3-08, M5-03), known limitations, signoff

## Source of truth
`docs/production-plan/SCREENS.md` view 60. Referenced, not duplicated.

## V3 view covered
- 60 Local bridge & plugins (M6-07)

## Validation
- Reviewed against SCREENS.md, M4-04, M3-08, M5-03, PRODUCT.md, BACKLOG.md, MASTER-DESIGN.md, QUALITY.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-07 signoff (HANDOFF.md). Link one focused PR with task ID M6-07.

## Next (M6)
- M6-08 Collaboration ADR and hosted auth (depends M5-05 — done)
- M6-09 Presence, comments, concurrent edits (depends M6-08)
