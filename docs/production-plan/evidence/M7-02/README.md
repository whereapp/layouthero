# M7-02 — Desktop release and update gate

## Status
Prepared. Awaiting maintainer release approval. **No tag or release is created or implied.**

## Acceptance (BACKLOG.md: M7-02)
"Install/update/rollback and file migration tested; no app store claims." Dependencies: M7-01 (done in this session).

## Deliverable
- `docs/production-plan/M7-02-desktop-release.md` — desktop release spec with:
  - Install/update/rollback lifecycle table (initial install, update check, update install, rollback, uninstall) with test status (not in alpha)
  - File migration: versioned document format, migration tested (save/reopen under old → upgrade → reopen under new), failed migration leaves original unchanged, rollback available, no overwrite of human changes
  - No app store claims: direct download + self-hosted Docker (M5-02) distribution channels; no in-app purchase/subscription/paid service claims
  - Update security: checksum + code signature verification, endpoint validated (M3-02), no secret logging
  - Offline behavior: app functions offline during update, update deferred until connectivity restored
  - View/task relationship (SCREENS.md view 89), dependencies satisfied (M7-01), known limitations, signoff

## Source of truth
SCREENS.md view 89 "Desktop file/bridge/update flows". Referenced, not duplicated.

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, SECURITY.md, QUALITY.md, M7-01, M5-02, BACKLOG.md, HANDOFF.md
- No code changes; no build/test impact
- No secrets, credentials, signing keys, or real endpoints

## Gate
Maintainer release approval required before M7-02 signoff (HANDOFF.md, PROJECT-TRACKER.md). Link one focused PR with task ID M7-02.

## Next (M7+)
- M7 complete after M7-02 signoff
- M8-01 Tablet/phone viewer, review and approval (depends M6-12)
