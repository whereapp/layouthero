# C3-06 — AI vertical gate

Status: automated gate passed.

- Review UI panel: `apps/web/src/routes/Review.tsx` — propose, approve, reject, undo; persists only after approval.
- Test: `apps/web/src/routes/reviewAi.test.tsx` — proposes without mutation, approves once, persists, undoes, rejects without mutation.
- Gate test: `packages/mcp-slice/src/c3-06.test.ts`:
  - Same approved edit from UI and MCP client gives identical `approvedContentSha256` (`bbc68fe6...7ce5`); see `ui-edit.json`, `client-edit.json`.
  - Two authorized adapters: mock + consented local HTTP (bearer header verified); pre-consent remote call blocked (`AUTHENTICATION_REQUIRED`).
  - 6 pilot scoped edits: 4 accepted, 1 rejected, 1 stale failure (`STALE_CONFLICT`); elapsed time and token estimate recorded; cost is `unknown (no price list)`; zero uncontrolled writes. See `pilot-report.json`.
- Tests: mcp-slice 9/9; web review test 1/1.
- Limitations: no paid external LLM endpoint or real credentials; adapters are mock + local authorized HTTP. Token cost is unknown because no price list is configured.
