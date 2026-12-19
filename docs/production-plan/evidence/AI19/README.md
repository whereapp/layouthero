# AI19 Evidence — Test klienta zewnętrznego (external MCP client)

- **Card:** AI19 · M3-07 · P0 · Alfa · **Wymaga:** AI08
- **Base SHA:** `f6fc653` (AI14 committed)
- **Scope implemented:**
  - `packages/permissions`: optional approval expiry (`OneUseApproval.expires_at`, `issued_by`, `OneUseApprovalOptions { ttl_ms, issued_by, now }`, optional `now` on `consumeApproval`). Expired approvals are denied with audit reason `approval expired` and are not consumed/marked used. Backward compatible: existing calls without options behave as before.
  - `packages/mcp`: optional approval gate on `buildDefaultTools(..., { approval })`; `propose` returns `operations_digest` (and `requires_approval`, optional TTL/issuer metadata); `apply` requires `approval_id` when the gate is enabled, pre-checks proposal state/revision, consumes the one-use approval via `PermissionManager` with expected revision + operations digest + clock, and only then calls `ProposalEngine.applyProposal`. Without `options.approval`, existing behavior is unchanged.
  - `packages/mcp-client`: `runExternalClientScenario` and `EXTERNAL_CLIENT_INFO` drive the existing MCP server through the existing `McpClientImpl` over stdio (in-process bound server) or remote HTTP (loopback): initialize, tools/list, read, propose, explicit consent callback returning an approval id, apply, final read. Emits versioned transcript (`layouthero.external-client-transcript.v1`) with client/server versions, transport, endpoint, shared file/scope, steps, consent and content hashes.
  - `packages/mcp-slice/src/ai19.test.ts`: acceptance across stdio + local loopback HTTP with the same fixture file and scope; negative expired-approval reuse.
- **Files:**
  - `packages/permissions/src/types.ts`, `manager.ts`, `index.ts`
  - `packages/mcp/src/types.ts`, `server.ts`, `index.ts`
  - `packages/mcp-client/src/external-client-scenario.ts`, `index.ts`
  - `packages/mcp-slice/src/ai19.test.ts`
  - `docs/production-plan/evidence/AI19/transcript-stdio.json`, `transcript-http.json`, `negative-expired-approval.json` (actual artifacts written by the test when `AI19_TRANSCRIPT_DIR` is set)

## Client and server versions (actual transcript fields)

- Client: `layouthero-external-client` version `0.1.0`, MCP protocol `2024-11-05`.
- Server: `layouthero` version `0.1.0`, MCP protocol `2024-11-05`.
- Transports checked: `stdio` (`stdio://in-process`, existing `McpClientImpl` bound to in-process MCP server) and `http` (`http://127.0.0.1:<ephemeral>/mcp`, local loopback HTTP server bridging JSON-RPC POSTs to `McpServer.handleRequest`).

## Test inputs

- Shared file: `benchmarks/native/adapter/fixtures/m1-04-rects.json`, SHA-256 `280025f8c489365c8d5944e0b30ed7e3b688eb371228a475b0cc7f30c716ceea` (computed from file contents in the test).
- Document: `doc-m104`, project `proj-m104`, base revision `7` (from fixture manifest), loaded separately for each transport via `fromJson`.
- Shared scope: actor `external-client-1`, actor kind `mcp_tool`, allowed scopes `["preview","write"]` (from `ROLE_SCOPES.mcp_tool`).
- Operation: `SetStyle` on node `card`, paint `{ kind: "solid", r: 29, g: 78, b: 216, a: 255 }`; operations digest `[{"id":{"value":"card"},"kind":"SetStyle","paint":{"a":255,"b":216,"g":78,"kind":"solid","r":29}}]`.
- Explicit consent: human-owner approval authority creates a one-use approval via `PermissionManager.createApproval(expected_revision, operations_digest, { ttl_ms: 5000, issued_by: "human-owner", now: "2026-12-19T12:00:00.000Z" })`; the independent client asks the consent callback before `apply`.
- No network beyond local loopback; no real model services; no secrets.

## Odbiór — expected vs actual

**Expected:** check stdio and remote connection with the same file and scope; discovery, read, proposal and explicit consent work.

**Actual (test 1, `discovers tools, reads, proposes and applies with explicit consent over stdio and remote with the same file and scope`):**
- Both transcripts:
  - `client` and `server` versions as above; `shared` equals `{ file: "benchmarks/native/adapter/fixtures/m1-04-rects.json", file_sha256: "280025f8...6ceea", actor_id: "external-client-1", actor_kind: "mcp_tool", allowed_scopes: ["preview","write"], document_id: "doc-m104", project_id: "proj-m104", base_revision: 7 }`.
  - Discovered tools: `read, propose, apply, reject, undo, render`.
  - Steps (all `ok`): `initialize`, `discover:tools/list`, `read` (revision 7, doc-m104, proj-m104), `propose` (base revision 7, requires_approval true, digest above), `consent` (approved by human-owner, expires_at `2026-12-19T12:00:05.000Z`), `apply` (revision 8, changed `[card]`), final `read` (revision 8).
  - Result: `applied: true`, `base_revision: 7`, `final_revision: 8`, `document_id: "doc-m104"`, `project_id: "proj-m104"`, `changed_ids: ["card"]`; store revision `8`; node `card` paint `{ kind: "solid", r: 29, g: 78, b: 216, a: 255 }`.
  - One allowed `consume_approval:<approval_id>` audit entry per harness.
- Cross-transport equality asserted:
  - `shared` equal; tool list equal; step phase/method/tool/ok sequence equal.
  - `initial_document_sha256` equal: `82673cda0801227d2ebe8a66491f7191fb60f1d77e97b4b7a244318d8b360b3d`.
  - `initial_content_sha256` equal: `71b9a923b46c387bab01f80884ee62ae937a4edf3c81469b20ae496fba952cb7`.
  - `final_content_sha256` equal: `6d7cb52064243a0bcc9322696b5931090ca3571bd83247face6148b82852f1c1` (content hash normalizes `manifest.updated_at`; full `final_document_sha256` differs between runs only because `DocumentStore` stamps `updated_at` with wall-clock time — HTTP run `...49db...` vs stdio run `...8aab...` as recorded in the transcript files).
  - `operations_digest`, `final_revision` (8), `changed_ids` (`["card"]`) equal.
- Actual transcript files: `transcript-stdio.json`, `transcript-http.json` (diff is limited to transport/endpoint, random proposal/approval ids, and wall-clock `updated_at`-dependent full final hash).

## Próba negatywna — expected vs actual

**Expected:** reusing an expired approval creates no operation.

**Actual (test 2, `denies reusing an expired approval without creating any operation`, loopback HTTP):**
- `propose` returns `proposal_id`, `base_revision: 7`, `requires_approval: true`, digest as above.
- `apply` without `approval_id` → error `APPROVAL_REQUIRED: explicit approval is required to apply this proposal`; revision stays `7`, proposal status `draft`.
- Approval created with `ttl_ms: 1000`, `now: "2026-12-19T12:00:00.000Z"` → `issued_by: "human-owner"`, `expires_at: "2026-12-19T12:00:01.000Z"`, `consumed: false`.
- Clock advanced to `2026-12-19T12:00:02.000Z` (past expiry):
  - First `apply` with the approval → error `APPROVAL_DENIED: approval expired`; revision stays `7`; document hash unchanged; proposal status `draft`.
  - Reuse of the same approval id in a second `apply` → error `APPROVAL_DENIED: approval expired`; revision stays `7`; document hash unchanged; proposal status `draft`; node `card` equals the initial canonical JSON (no operation applied).
- Permission audit log has two denied `consume_approval:<id>` entries, both with reason `approval expired`.
- Actual artifact: `negative-expired-approval.json`.

## Commands run and real output

```
$ pnpm --filter @layouthero/permissions lint   -> tsc --noEmit (exit 0)
$ pnpm --filter @layouthero/mcp lint           -> tsc --noEmit (exit 0)
$ pnpm --filter @layouthero/mcp-client lint    -> tsc --noEmit (exit 0)
$ pnpm --filter @layouthero/mcp-slice lint     -> tsc --noEmit (exit 0)

$ AI19_TRANSCRIPT_DIR=/tmp/ai19-transcripts pnpm --filter @layouthero/mcp-slice test -- src/ai19.test.ts
 ✓ src/ai19.test.ts (2 tests) 258ms
 Test Files  1 passed (1)
      Tests  2 passed (2)

$ pnpm --filter @layouthero/permissions test   -> 5 files, 51 passed (51)
$ pnpm --filter @layouthero/mcp test          -> 1 file, 8 passed (8)
$ pnpm --filter @layouthero/mcp-client test   -> 1 file, 6 passed (6)
$ pnpm --filter @layouthero/mcp-slice test    -> 4 files, 11 passed (11) (including C3-05 4/4, C3-06 2/2, ai19 2/2)
```

## Limitations and open gates

- `stdio` here uses the existing in-process client binding (`McpClientImpl.bindServer` to the existing MCP server), not a separate OS child process. Real child-process stdio transport and a third-party MCP client binary are OPEN; the server's line-framed `serveStdio` loop is covered by existing C3-05 tests.
- Remote connection is verified only over local loopback `127.0.0.1` HTTP. Public hosting, TLS, external network auth, SSRF for public endpoints and real remote deployment stay OPEN.
- The independent client is a scenario runner using the repository's `@layouthero/mcp-client`; no external third-party MCP client product was installed or tested. Real AI/model service integration is not contacted and stays OPEN.
- Expiry uses an injectable clock in the scenario; production clock source and approval UI presentation/revocation flows remain OPEN.
- Existing default MCP tool behavior without an approval gate is unchanged for backward compatibility; the approval gate is opt-in via `buildDefaultTools` options. Existing package suites passed after the change: permissions 51/51, mcp 8/8, mcp-client 6/6, mcp-slice 11/11 (C3-05 4/4, C3-06 2/2, mcp-slice 3/3, AI19 2/2).
