# C3-05 — MCP server and real client connectivity

Status: protocol and stdio smoke passed; live model turn in Codex unavailable.

- Versioned MCP tools: `read`, `propose`, `apply`, `reject`, `undo`, `render` (`1.0.0`).
- Scoped permissions enforced by `@layouthero/permissions`; forbidden calls return `-32001`.
- CLI: `layouthero mcp serve --file <document.json>`.
- Bundle: `lh-mcp-server.mjs` (built with rolldown); fixture: `fixture-document.json`.
- Client smoke (temporary configs, not committed):
  - Hermes v1.0.6: connected, 6 tools listed.
  - Claude Code 2.1.350: connected.
  - Codex CLI 0.178.0: server registered/enabled, but `codex login status` = `Not logged in`, so no live turn.
- Tests: `packages/mcp-slice/src/c3-05.test.ts` — 4 tests pass; package tests 7/7.
- Limitation: Codex and Claude did not execute a full model-driven edit; connection smoke only.
