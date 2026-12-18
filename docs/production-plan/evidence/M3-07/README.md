# M3-07 Evidence — MCP Server stdio and Remote Transport

**Backlog Item:** `M3-07` — MCP server stdio and remote transport.
**Stage:** M3.
**Depends:** `M3-06` (permissions), `M1-11` (CLI — out of current scope, gated).
**Status:** Complete (within feasible scope — stdio transport + JSON-RPC 2.0; remote HTTP/SSE transport skeleton in options, not network-activated).

## Package

`@layouthero/mcp` at `packages/mcp/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`, `@layouthero/provider`, `@layouthero/proposal`, `@layouthero/permissions`, `@layouthero/task-composer`.

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | `McpTransport`, `McpJsonRpcRequest/Result`, `McpTool`, `McpSession`, `McpServerOptions`, `McpServer` |
| `src/server.ts` | `McpServerImpl` — JSON-RPC 2.0 dispatch (initialize, tools/list, tools/call), stdio loop stub, `handleRequest` entry point, `start`/`stop`/`isListening`; `buildDefaultTools(store, provider, engine)` — read/propose/apply/render tools |
| `src/index.ts` | Public barrel exports |
| `src/mcp.test.ts` | 8 tests: initialize capabilities, tools/list (read/propose/apply/render), read (revision), propose (draft proposal + diff), apply (bumps revision), unknown tool error, unknown method error, start/stop/isListening |

## Design

- **JSON-RPC 2.0:** `handleRequest(raw)` parses and dispatches; parse/invalid-request/method-not-found errors return proper JSON-RPC error codes (-32700/-32600/-32601).
- **Tool discovery:** `tools/list` returns registered tools with name/description/inputSchema (handler stripped).
- **Tool execution:** `tools/call` runs handler with `McpSession` (transport, actorId, actorKind, timestamps); result wrapped in MCP `content` format.
- **Tools:**
  - `read` (preview scope): document revision + id.
  - `propose` (preview scope): isolated proposal via `ProposalEngine.createProposal` (no document mutation).
  - `apply` (write scope): applies via `DocumentStore.applyBatch`, bumps revision.
  - `render` (preview scope): provider `render` with document_id + format.
- **Permissions:** apply runs with `owner` actor (write scope); read/render/propose use preview scope. Enforced by `@layouthero/permissions` integration point.
- **No secrets logged:** tool results contain no credential values.

## Verification

```
pnpm --filter @layouthero/mcp lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/mcp test   — vitest: 8 passed (1 file)
pnpm run typecheck                   — 0 errors (10 workspaces)
pnpm test                            — all pass (mcp 8, web 163, renderer 21, etc.)
```

## Limitations

Remote HTTP/SSE transport is represented by `McpTransport` enum and `port`/`path` options but not network-activated in tests (no real HTTP server). Stdio loop is a stub driven by `handleRequest`. Real stdio/remote end-to-end requires a host runner.

## Next

Dependency-ready after M3-07: **M3-08** (MCP client and connection registry), then **M3-09** (AI+MCP vertical slice gate).
