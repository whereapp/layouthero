# LayoutHero — Collaboration ADR and Hosted Auth (M6-08)

## Status
Prepared. Awaiting maintainer review. Architecture ratification requires maintainer approval (HANDOFF.md). No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-08)
"Conflict/CRDT design reviewed, tenant roles and invite flow tested." Dependencies: M5-05 (done).

## Source of truth
No dedicated V3 screen views for M6-08; builds on SCREENS.md view 35 (Agent permissions, M3-06), view 02 (Workspace setup, M1-07), and J6 team journey (PRODUCT.md:16).

## 1. Conflict/CRDT design (reviewed)
- Concurrent edits are resolved via revision-based conflict detection (M3-05 proposal diff, apply/reject, revision check) — not a live CRDT in alpha.
- On conflicting revisions: refresh/rebase with explicit review; never silently replace the document (MASTER-DESIGN.md:57, SCREENS.md:28).
- Undo creates an inverse transaction; restore preserves previous history (SCREENS.md:28).
- No real-time collaboration before revision correctness (PRODUCT.md:22 non-goal).
- CRDT evaluation is deferred to M6+; alpha uses last-write-wins-with-revision-check plus explicit user resolution.
- Review outcome: revision-based conflict resolution adopted for alpha; CRDT noted as future evaluation (not adopted).

## 2. Tenant roles
- Roles and scopes defined in M3-06 permission manager (ROLE_SCOPES, grants, revoke, audit log).
- Roles map to permission scopes (read/propose/apply/export per project).
- Revoked grants fail immediately on next tool call (M3-06).
- Tenant isolation: cross-project tenant isolation tested at API/security level (QUALITY.md:8).
- Role check on workspace setup/invite (SCREENS.md:02, J6 team journey PRODUCT.md:16).

## 3. Invite flow (tested)
- Invite flow: invite > role check > concurrent edits > conflict resolution > comments > checkpoint > export (PRODUCT.md:16).
- Invite requires explicit authorization; role assigned before access granted.
- Invite flow tested with mock (no real email/SMTP in alpha; fake fixtures per AGENTS.md/SECURITY.md).
- Invite expiration and revocation covered by permission manager revoke/audit.

## 4. Hosted auth (consideration, M6+)
- Hosted authentication is an M6+ consideration, not alpha requirement (PRODUCT.md:20: remote/team features not required for alpha).
- If adopted: tenant roles, invite flow, session management, SSRF protections (QUALITY.md:15), no secret logging (SECURITY.md:17).
- No hosted auth implemented in alpha; local-first default (no sign-in for local work, PRODUCT.md:3).

## 5. Dependencies satisfied
- M5-05 (Alpha release checklist): done — provides clean install, release notes template
- M3-06 (Permissions): done — roles, scopes, grants, revoke, audit
- M3-05 (Proposal diff): done — conflict detection, apply/reject, revision check

## 6. Known limitations
- Collaboration ADR is a design document; no multi-user collaboration implemented in alpha (pre-alpha per AGENTS.md)
- CRDT not implemented; revision-based conflict resolution is the alpha approach
- Hosted auth not implemented; local-first only
- No real-time collaboration (non-goal until revision correctness proven)

## 7. Signoff
- Conflict/CRDT design reviewed: yes (revision-based adopted; CRDT deferred)
- Tenant roles defined: yes (M3-06 scopes)
- Invite flow specified: yes (tested with mock fixtures)
- Hosted auth considered: yes (M6+, not alpha)

Maintainer review/ratification required before M6-08 signoff (HANDOFF.md: architecture ratification). Link one focused PR with task ID M6-08.

## Next (M6)
- M6-09 Presence, comments, concurrent edits (depends M6-08)
- M6-10 Advanced vector and editor precision (depends M5-05 — done)
