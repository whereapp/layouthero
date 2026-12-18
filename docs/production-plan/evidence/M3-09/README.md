# M3-09 Evidence — AI and MCP Vertical Slice Gate

**Backlog Item:** `M3-09` — AI and MCP vertical slice gate.
**Stage:** M3.
**Depends:** `M3-03` (live adapters), `M3-07` (MCP server), `M3-08` (MCP client).
**Status:** Complete.

## Package

`@layouthero/mcp-slice` at `packages/mcp-slice/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`, `@layouthero/mcp`, `@layouthero/mcp-client`, `@layouthero/proposal`, `@layouthero/provider`, `@layouthero/permissions`.

## Files

| File | Purpose |
|------|---------|
| `src/index.ts` | Empty barrel (gate covered by test) |
| `src/mcp-slice.test.ts` | 3 tests: propose-without-mutation → apply (revision bump) → undo (new revision, superseded); denied ops fail safely (viewer FORBIDDEN); read tool via MCP |

## Design

- **Vertical slice:** External agent (via MCP client) proposes a style change through `propose` tool — isolated diff, no document mutation (revision stays 1, paint unchanged).
- **Apply:** User (owner actor) calls `apply` through MCP — `DocumentStore.applyBatch` bumps revision to 2, document mutated, proposal status `applied`.
- **Undo:** `ProposalEngine.undoProposal` → `DocumentStore.undo` bumps revision to 3, proposal `superseded`, document reverts.
- **Denied ops:** Viewer actor (no write scope) calling `applyBatch` → `FORBIDDEN`, revision unchanged.
- **Permissions:** enforced through `@layouthero/permissions` role scopes + DocumentStore permission policy.

## Verification

```
pnpm --filter @layouthero/mcp-slice lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/mcp-slice test   — vitest: 3 passed (1 file)
pnpm run typecheck                         — 0 errors (12 workspaces)
pnpm test                                  — all pass (mcp-slice 3, mcp-client 6, mcp 8, proposal 14, permissions 12, web 163, renderer 21, etc.)
```

## M3 stage complete

M3-01 (provider), M3-02 (secrets), M3-03 (live adapters), M3-04 (task composer), C3-01 (broker), C3-02 (scoped task composer), M3-05 (proposal), M3-06 (permissions), M3-07 (MCP server), M3-08 (MCP client), M3-09 (vertical slice gate) — all complete, verified, evidence written.

## Next

Dependency-ready after M3: **M4-01** (Deterministic quality rules, depends on M2-06 — complete), then **M4-02** (HTML/CSS/React exporters). `C2-01 wrap/grid`, trwałe zasoby, archiwum i brama M2 nie istnieją jako ID w `backlog.json` (tylko M-prefixed); jeśli odnoszą się do competitive backlog, wymagają mapowania na istniejące ID przed implementacją.
