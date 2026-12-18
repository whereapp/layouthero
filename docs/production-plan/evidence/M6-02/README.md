# M6-02 — Product Map and screen inventory

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-02)
"Map links actual frames, missing screen actions and state inventory." Dependencies: M6-01 (done).

## Deliverable
- `docs/production-plan/M6-02-product-map.md` — product map with:
  - Core navigation shell (five stages: Plan, Explore, Design, Review, Deliver)
  - Alpha-reachable screens mapped to SCREENS.md IDs + tasks + states + links
  - Deferred/later-milestone screens flagged (26, 27, 30–35, 40–65)
  - Screen inventory with states: default, loading, empty, error, offline, read-only/denied
  - Missing screen actions flagged (26, 27, 30–35, 40–65)
  - State inventory coverage: 22 alpha screens with all general states; 3 with partial states
  - Signoff section

## Source of truth
`docs/production-plan/SCREENS.md` (65 V3 reference IDs). This map references IDs; does not duplicate screen definitions.

## V3 views covered
- 14 Product map (M6-02)
- 15 Screen inventory (M6-02)

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, BACKLOG.md, M6-01 brief
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-02 signoff (HANDOFF.md). Link one focused PR with task ID M6-02.

## Next (M6)
- M6-03 Coverage matrix and quality gate expansion (depends M6-02, M4-01)
