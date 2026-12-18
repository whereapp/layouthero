# M9-01 — Extension SDK and ecosystem

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M9-01)
"Sandboxed sample extension, API versioning, permissions and distribution rules." Dependencies: M6-12 (done).

## Deliverable
- `docs/production-plan/M9-01-extension-sdk.md` — extension SDK spec with:
  - Sandboxed sample extension: core capabilities demo (read, propose, UI panel, command palette)
  - Extension API: typed surface (readProject, proposeOperations, addUIPanel, registerCommand, onProjectChange); semver with stability levels
  - Permissions: extends M3-06 (ROLE_SCOPES, grants, revoke, audit); per-project/global, revocable; one-use approval for destructive ops
  - Distribution rules: signed packages, sandbox verification, no auto-updates without consent, local/private/public channels
  - SDK structure: `@layouthero/extension-sdk` typed client; host implements host API; message passing; version negotiation
  - View/task relationship (view 88), dependencies satisfied (M6-12), known limitations, signoff

## Source of truth
SCREENS.md view 88 "Plugin install & trust". Referenced, not duplicated.

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, SECURITY.md, M6-12, BACKLOG.md, MASTER-DESIGN.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M9-01 signoff (HANDOFF.md). Link one focused PR with task ID M9-01.

## Next (M9)
- M9-02 Website adaptation and implementation verification (depends M9-01, M6-11 — both done)
