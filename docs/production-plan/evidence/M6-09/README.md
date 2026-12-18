# M6-09 — Presence, comments and concurrent edits

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-09)
"Concurrent edit/recovery tests, role isolation and comment lifecycle." Dependencies: M6-08 (done).

## Deliverable
- `docs/production-plan/M6-09-concurrency.md` — concurrency spec with:
  - Concurrent edit/recovery tests: revision-based conflict, refresh/rebase with explicit review, two-tab conflict, recovery, fuzz tests
  - Role isolation: M3-06 permission scopes, cross-project isolation, revoked grants fail immediately, one-use approval
  - Comment lifecycle: created/edited/resolved/deleted; permission-scoped; inverse transaction/tombstone; orphaned comments flagged
  - Dependencies satisfied (M6-08, M1-03, M1-06), known limitations, signoff

## Source of truth
M1-03, M1-06, M3-06, M6-08, QUALITY.md. No dedicated V3 screen views.

## Validation
- Reviewed against M1-03, M1-06, M3-06, M6-08, QUALITY.md, PRODUCT.md, BACKLOG.md, MASTER-DESIGN.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-09 signoff (HANDOFF.md). Link one focused PR with task ID M6-09.

## Next (M6)
- M6-10 Advanced vector and editor precision (depends M5-05 — done)
- M6-11 AI design intelligence and benchmark (depends M6-03, M6-04 — both done)
