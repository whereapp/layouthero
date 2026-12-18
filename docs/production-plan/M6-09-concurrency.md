# LayoutHero — Presence, Comments and Concurrent Edits (M6-09)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-09)
"Concurrent edit/recovery tests, role isolation and comment lifecycle." Dependencies: M6-08 (done).

## Source of truth
Builds on M1-03 (atomic commands, undo/redo, conflict), M1-06 (local storage and recovery, two-tab conflict), M3-06 (permission scopes/role isolation), M6-08 (collaboration ADR), QUALITY.md (fuzz/E2E conflict recovery). No dedicated V3 screen views.

## 1. Concurrent edit/recovery tests
- Concurrent edits detected via revision-based conflict (M3-05 proposal diff, apply/reject, revision check).
- On conflicting revisions: refresh/rebase with explicit review; never silently replace (MASTER-DESIGN.md:57).
- Two-tab conflict: simultaneous edits in two tabs resolved with explicit user choice (M1-06 acceptance).
- Recovery: save/reopen/export recovery on simulated error, quota and two-tab conflict (M1-06 acceptance).
- Fuzz tests: valid operation sequences, malformed input, inverse restores canonical content; invalid batch leaves original unchanged (QUALITY.md:4).

## 2. Role isolation
- Permission scopes enforced per-project (M3-06 ROLE_SCOPES, grants, revoke, audit log).
- Cross-project tenant isolation tested (QUALITY.md:8).
- Revoked grants fail immediately on next tool call (M3-06).
- One-use approval with expected_revision + operations_digest + actor match (M3-06 consumeApproval).
- Comments/edits by one role visible only within granted scope; denied roles cannot read/write (M3-06 can()).

## 3. Comment lifecycle
- Comment states: created, edited, resolved, deleted (lifecycle transitions).
- Comment create/edit/resolve/delete require appropriate permission scope (M3-06).
- Comment history preserved; resolve/delete creates inverse transaction or tombstone (undo support, M1-03).
- Orphaned comments (referencing deleted node) flagged as diagnostics.

## 4. View/task relationship
No dedicated V3 screen views for M6-09; builds on:
- SCREENS.md view 35 (Agent permissions, M3-06) — permission enforcement
- SCREENS.md view 28 (Version history, M1-10) — history/restore
- PRODUCT.md J6 team journey — concurrent edits, comments, checkpoint

## 5. Dependencies satisfied
- M6-08 (Collaboration ADR): done — conflict/CRDT design, tenant roles, invite flow
- M1-03 (Atomic commands): done — batch atomicity, undo/redo, conflict, idempotency, fuzz tests
- M1-06 (Local storage and recovery): done — two-tab conflict, quota, recovery

## 6. Known limitations
- Presence/comments/concurrent edits are specification artifacts; no multi-user UI implemented in alpha (pre-alpha per AGENTS.md)
- Real-time presence (cursors, online status) not implemented; deferred beyond alpha
- Comment lifecycle is document-model level; no comment UI thread implemented
- No real-time collaboration before revision correctness (PRODUCT.md:22 non-goal)

## 7. Signoff
- Concurrent edit/recovery tests specified: yes (section 1)
- Role isolation specified: yes (section 2)
- Comment lifecycle specified: yes (section 3)

Maintainer review required before M6-09 signoff (HANDOFF.md). Link one focused PR with task ID M6-09.

## Next (M6)
- M6-10 Advanced vector and editor precision (depends M5-05 — done)
- M6-11 AI design intelligence and benchmark (depends M6-03, M6-04 — both done)
