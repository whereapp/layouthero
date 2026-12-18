# M6-05 — Prototype interactions and presentation

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-05)
"Flow links, preview, back/reset and unsupported interaction diagnostics." Dependencies: M6-02 (done).

## Deliverable
- `docs/production-plan/M6-05-prototype.md` — prototype interactions spec with:
  - Flow links: connect triggers to destinations/overlays; validate missing targets
  - Preview/presentation: present start frame, navigate interactions, reset prototype; read-only (no canonical mutation)
  - Back/reset behavior: back navigation returns to previous frame; reset returns to start frame
  - Unsupported interaction diagnostics table: dangling edge, invalid event, circular flow warning, no start frame, missing destination
  - Read-only guarantee referencing M3-04/M3-05 isolated render
  - View-to-task mapping (26–27), dependencies satisfied, known limitations, signoff

## Source of truth
`docs/production-plan/SCREENS.md` views 26–27. Referenced, not duplicated.

## V3 views covered
- 26 Prototype connections, 27 Present & preview (both M6-05)

## Validation
- Reviewed against SCREENS.md, M6-02, M3-04, M3-05, M3-06, PRODUCT.md, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-05 signoff (HANDOFF.md). Link one focused PR with task ID M6-05.

## Next (M6)
- M6-06 Code component mapping and Git handoff (depends M4-06, M6-01 — both done)
- M6-07 Host plugins and local bridge (depends M4-04, M3-08, M5-03 — all done)
