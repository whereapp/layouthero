# C3-03 — Proposal review, preview and revoke

Status: automated gate passed.

- `@layouthero/proposal` computes `affected_page_ids` / `affected_frame_ids`, supports `previewOperations()` without mutation and `revokeProposal()`.
- Apply is single-use; replay returns explicit `PROPOSAL_ALREADY_APPLIED`.
- Test: `packages/proposal/src/c3-03.test.ts` — 17 tests pass.
- Visual evidence: `before.png`, `after.png`, `visual-diff.json` (WASM renderer; changed pixels 85410/85410; affected page-1, frame-a).
- Commands: `pnpm --filter @layouthero/proposal test`, `pnpm --filter @layouthero/proposal lint`.
- Limitation: visual diff is a fixture comparison, not pixel parity for arbitrary documents.
