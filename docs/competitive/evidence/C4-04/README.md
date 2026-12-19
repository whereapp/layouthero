# C4-04 — Figma and Penpot import assessment

Status: separate automated assessments passed; no live vendor API calls.

- Code: `packages/cli/src/importers.ts` — `assessFigmaImport`, `assessPenpotImport`.
- Figma: REST API v1 `/v1/files/:key`; scope `file_read`; rights and losses recorded.
- Penpot: RPC `get-file` (Penpot 2.x); scope `read:files`; rights and losses recorded.
- Mapping covers frames/boards, text, components and instances; vectors/paths are listed as losses/unmapped.
- Permission gate: missing token or scope returns `PERMISSION_REQUIRED`, `attempted=false`, `networkCalls=0`; fetch is not called.
- Test: `packages/cli/src/c4-04.test.ts` — 2 tests pass; report `assessment.json`.
- Limitation: assessed against synthetic payloads and documented API versions (assessed 2026-12-19); live Figma/Penpot access was not performed because no credentials were provided.
