# M3-06 Evidence — Permissions and Audit

**Backlog Item:** `M3-06` — Permissions and audit.
**Stage:** M3.
**Depends:** `M3-02` (secret storage), `M3-05` (proposal diff/apply).
**Status:** Complete.

## Package

`@layouthero/permissions` at `packages/permissions/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core` (for `Id` type).

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | `PermissionScope`, `Role`, `ROLE_SCOPES`, `PermissionDecision`, `PermissionGrant`, `AuditEntry`, `OneUseApproval`, `PermissionManager`, `PermissionManagerOptions` |
| `src/manager.ts` | `PermissionManagerImpl` — `can`/`grant`/`revoke`/`listGrants`, `audit`/`getAuditLog`, `createApproval`/`consumeApproval` (one-use), `clear` |
| `src/index.ts` | Public barrel exports |
| `src/permissions.test.ts` | 12 tests: role scopes, can/grant/revoke, resource-scoped grants, audit log entries, one-use approval (create/consume/reject), clear |

## Design

- **Role-based scopes:** owner/editor have full; viewer preview+audit_read; ai_agent/mcp_tool preview+write; plugin preview only.
- **`can(scope, resource_id?)`:** checks role scope first, then optional revoked grant; resource-scoped calls require an active (non-revoked) grant.
- **Audit log:** every `can`/`grant`/`revoke`/`consumeApproval` writes an `AuditEntry` (actor, action, result, reason, timestamp).
- **One-use approvals:** `createApproval` + `consumeApproval` with actor/revision/digest validation; consumed approvals cannot be reused.
- **No secrets logged:** audit entries contain no credential values.

## Verification

```
pnpm --filter @layouthero/permissions lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/permissions test   — vitest: 12 passed (1 file)
pnpm run typecheck                           — 0 errors (9 workspaces)
pnpm test                                    — all pass (permissions 12, web 163, renderer 21, etc.)
```

## Next

Dependency-ready after M3-06: **M3-07** (MCP server stdio/remote), then **M3-08** (MCP client), **M3-09** (AI+MCP vertical slice gate).
