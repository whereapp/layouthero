# M6-03 — Coverage matrix and quality gate expansion

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-03)
"State requirements linked to evidence; stale findings and exception reason." Dependencies: M6-02 (done), M4-01 (done).

## Deliverable
- `docs/production-plan/M6-03-coverage-matrix.md` — coverage matrix with:
  - Requirement/state links to frames/screens (SCREENS.md IDs)
  - Evidence source per link (M6-01, M6-02, SCREENS.md, M3-09 gate)
  - Coverage status: 13 covered / 1 deferred (J6 team)
  - Stale findings: 0 tracked
  - Exception reasons recorded (J6 deferred — remote/team not required for alpha)
  - Quality gate expansion referencing M4-01 deterministic quality rules
  - Known limitations and signoff

## Source of truth
`docs/production-plan/SCREENS.md` view 52 (Coverage matrix), `M6-01-brief.md`, `M6-02-product-map.md`.

## V3 view covered
- 52 Coverage matrix (M6-03)

## Validation
- Reviewed against SCREENS.md, M6-01, M6-02, PRODUCT.md, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-03 signoff (HANDOFF.md). Link one focused PR with task ID M6-03.

## Next (M6)
- M6-04 Branches and exploration comparison (depends M6-02, M3-05 — both done)
