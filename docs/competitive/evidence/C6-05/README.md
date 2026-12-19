# C6-05 — Concurrent work and team control

Generated: 2026-12-19T16:12:46.431Z
Source: `packages/permissions/src/c6-05.test.ts` real test run against `@layouthero/permissions`.

Status: automated evidence generated from real test results. The consistency ADR is **proposed — pending maintainer approval**; no approval is claimed.

## Module

- `packages/permissions/src/collaboration.ts` — `CollaborationHub` / `createCollaborationHub`: project isolation, role/scope enforcement through existing `PermissionManager` and `ROLE_SCOPES`, revision-based concurrent editing with explicit conflict resolution (`keep_local`, `merge`, `accept_remote`), offline edit queue with reconnect replay (never silently dropped), presence with TTL/heartbeat, reconnect missed-event sync, comment lifecycle (created/edited/resolved/deleted) with tombstones and history, audit log access and redaction, snapshot recovery (`snapshotProject` / `restoreProject`).
- Exported from `packages/permissions/src/index.ts`.
- Functional tests: `packages/permissions/src/collaboration.test.ts`; evidence/threat tests: `packages/permissions/src/c6-05.test.ts`.

## Concurrency traces (5/5 scenarios passed)

- PASS `reconnect-presence` — Presence TTL, cursor, disconnect, missed events and reconnect (6 observed steps)
- PASS `concurrent-edits-and-conflicts` — Revision conflicts resolved explicitly with keep_local, merge and accept_remote (8 observed steps)
- PASS `offline-queue-replay` — Offline edits queued, replayed on reconnect, conflicts preserved until explicit resolution (7 observed steps)
- PASS `comment-lifecycle` — Comment created, edited, resolved, deleted with tombstone and history (9 observed steps)
- PASS `recovery-snapshot-restore` — Snapshot recovery preserves document, comments, history, processed ops, revocations and offline queue (5 observed steps)

## Threat tests (38/38 cases passed)

- `unauthorized_read`: 4/4 passed
- `unauthorized_write`: 2/2 passed
- `unauthorized_comment`: 6/6 passed
- `cross_project_isolation`: 5/5 passed
- `revoked_grants`: 5/5 passed
- `stale_duplicate_replay`: 6/6 passed
- `malformed_inputs`: 10/10 passed

## Evidence files

- `concurrency-traces.json` — observed steps and outcomes for reconnect/presence, concurrent edits and conflict resolution, offline queue replay, comment lifecycle and snapshot recovery.
- `threat-tests.json` — observed results for unauthorized read/write/comment, cross-project isolation, revoked grants, stale/duplicate replay and malformed inputs.
- `ADR-collaboration.md` — consistency ADR, status proposed/pending maintainer approval.

## Reproduce

```sh
pnpm --filter @layouthero/permissions run test
pnpm --filter @layouthero/permissions run lint
```

## Limits

- In-memory, single-process module in `packages/permissions`; no network transport, hosted auth, real-time server or multi-user UI.
- Concurrency uses revision-based conflict detection, not a CRDT (see ADR).
- Presence is ephemeral and TTL-based; offline edits are queued in the session and preserved in snapshots, not persisted to disk by this package.
- Permission checks reuse existing roles/scopes; comment editing/deleting is limited to the author or owner, resolving requires write scope.
- ADR consistency decision awaits maintainer review; this evidence does not claim approval.
