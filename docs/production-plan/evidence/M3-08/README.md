# M3-08 Evidence — MCP Client and Connection Registry

**Backlog Item:** `M3-08` — MCP client and connection registry.
**Stage:** M3.
**Depends:** `M3-06` (permissions).
**Status:** Complete.

## Package

`@layouthero/mcp-client` at `packages/mcp-client/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`, `@layouthero/permissions`, `@layouthero/mcp`, `@layouthero/proposal`, `@layouthero/provider`.

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | `McpClientTransport`, `McpClientOptions`, `McpClient`, `Connection`, `SsrfPolicy`, `ConnectionRegistry` |
| `src/client.ts` | `McpClientImpl` — JSON-RPC 2.0 client over in-memory (`McpServer.handleRequest`) and HTTP (`fetch`) transport; `connect`/`close`/`request`/`listTools`/`callTool`/`isConnected` |
| `src/registry.ts` | `ConnectionRegistryImpl` — `register`/`get`/`list`/`connect`/`disconnect`; SSRF policy (`allowedHosts`, `blockPrivateRanges`); `isAllowedHost` blocks localhost/private ranges |
| `src/index.ts` | Public barrel exports |
| `src/mcp-client.test.ts` | 6 tests: register/list/get connections, SSRF allow/block (localhost, 127.0.0.1, 10.*, 192.168.*), setSsrfPolicy/getSsrfPolicy, disconnect, in-memory client listTools/callTool read, unknown method throws |

## Design

- **JSON-RPC 2.0 client:** `request(method, params)` sends to in-memory `McpServer` or HTTP `fetch` endpoint; parses result or throws on `error`.
- **Tool discovery/call:** `listTools()` returns tool definitions; `callTool(name, args)` executes through server handler.
- **Connection registry:** tracks connections with transport/url/connected state; `connect` creates client and (for stdio) binds an `McpServer` instance.
- **SSRF controls:** `isAllowedHost` rejects hosts not in `allowedHosts` (when set) and private ranges (localhost, 127.0.0.1, ::1, 10.x, 172.16-31.x, 192.168.x) when `blockPrivateRanges`. `connect` throws for unallowed hosts.
- **No secrets logged:** client results contain no credential values.

## Verification

```
pnpm --filter @layouthero/mcp-client lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/mcp-client test   — vitest: 6 passed (1 file)
pnpm run typecheck                          — 0 errors (11 workspaces)
pnpm test                                   — all pass (mcp-client 6, mcp 8, web 163, renderer 21, etc.)
```

## Next

Dependency-ready after M3-08: **M3-09** (AI and MCP vertical slice gate — external agent creates proposal, user applies/undoes, denied ops fail safely).
