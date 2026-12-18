# M7-01 — Desktop packaging and OS integrations

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M7-01)
"macOS/Windows/Linux target matrix, offline files, keychain, bridge and signing decisions." Dependencies: M5-05 (done), M6-07 (done).

## Deliverable
- `docs/production-plan/M7-01-desktop-packaging.md` — desktop packaging spec with:
  - Target matrix (macOS Intel, macOS Apple Silicon, Windows, Linux) with [TBD] packaging tool, bridge plugin, code signing, offline fields awaiting maintainer decision
  - Offline files: local-first IndexedDB storage, recovery bundle backup/restore, no mandatory network
  - Keychain: optional OS keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service); localStorage AES-GCM-256 default; secrets never plaintext/logged/project JSON
  - Bridge: authenticated local channel, loopback + origin checks, trusted path install, unsupported conversions as diagnostics
  - Signing decisions: macOS notarization/Gatekeeper, Windows Authenticode, Linux distribution-specific; all maintainer decisions; no app store claims
  - View/task relationship (SCREENS.md view 89), dependencies satisfied (M5-05, M6-07), known limitations, signoff

## Source of truth
SCREENS.md view 89 "Desktop file/bridge/update flows". Referenced, not duplicated.

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, SECURITY.md, QUALITY.md, M6-07, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, signing keys, or real endpoints

## Gate
Maintainer review required before M7-01 signoff (HANDOFF.md). Link one focused PR with task ID M7-01.

## Next (M7)
- M7-02 Desktop release and update gate (depends M7-01)
