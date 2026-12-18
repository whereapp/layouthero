# M6-08 — Collaboration ADR and hosted auth

## Status
Prepared. Awaiting maintainer review/ratification (architecture decision). No tag/release implied.

## Acceptance (BACKLOG.md: M6-08)
"Conflict/CRDT design reviewed, tenant roles and invite flow tested." Dependencies: M5-05 (done).

## Deliverable
- `docs/production-plan/M6-08-collaboration.md` — collaboration ADR with:
  - Conflict/CRDT design reviewed: revision-based conflict resolution adopted for alpha; CRDT deferred; no silent document replacement; undo/redo via inverse transactions
  - Tenant roles: M3-06 ROLE_SCOPES, grants, revoke, audit; cross-project isolation
  - Invite flow: invite > role check > concurrent edits > conflict > comments > checkpoint > export; tested with mock fixtures
  - Hosted auth consideration: M6+, not alpha; local-first default
  - Dependencies satisfied (M5-05, M3-06, M3-05), known limitations, signoff

## Source of truth
SCREENS.md views 35 (Agent permissions), 02 (Workspace setup); PRODUCT.md J6 team journey; QUALITY.md threat model; SECURITY.md.

## V3 views covered
None dedicated to M6-08; builds on views 35 and 02 (owned by M3-06/M1-07).

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, QUALITY.md, SECURITY.md, MASTER-DESIGN.md, M3-05, M3-06, M6-06
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review/ratification (architecture) required before M6-08 signoff (HANDOFF.md). Link one focused PR with task ID M6-08.

## Next (M6)
- M6-09 Presence, comments, concurrent edits (depends M6-08)
- M6-10 Advanced vector and editor precision (depends M5-05 — done)
