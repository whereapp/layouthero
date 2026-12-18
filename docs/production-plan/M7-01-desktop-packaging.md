# LayoutHero — Desktop packaging and OS integrations (M7-01)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M7-01)
"macOS/Windows/Linux target matrix, offline files, keychain, bridge and signing decisions." Dependencies: M5-05 (done), M6-07 (done).

## Source of truth
SCREENS.md view 89 "Desktop file/bridge/update flows" (offline, denied, migration, rollback states). No dedicated V3 screen views beyond that reference.

## 1. Target matrix
Desktop packaging targets are declared per OS. No binary is shipped in alpha; this document records the target matrix and decisions.

| Target | OS | Packaging tool | Bridge plugin | Code signing | Offline files | Status |
|--------|----|----------------|---------------|--------------|---------------|--------|
| macOS (Intel) | macOS x64 | [TBD] | [TBD] | [TBD] | [TBD] | Planned |
| macOS (Apple Silicon) | macOS arm64 | [TBD] | [TBD] | [TBD] | [TBD] | Planned |
| Windows | Windows x64 | [TBD] | [TBD] | [TBD] | [TBD] | Planned |
| Linux | Linux x64 | [TBD] | [TBD] | [TBD] | [TBD] | Planned |

[TBD] fields require maintainer decision before M7-01 signoff. Builds are not produced in alpha.

## 2. Offline files
LayoutHero is local-first by design (PRODUCT.md:3). Desktop packaging must preserve offline behavior:
- Projects stored in browser IndexedDB (no server required)
- Backup/restore via client-side recovery bundle (M5-02)
- No mandatory network access for local workflow
- Offline state reflected in UI (SCREENS.md: default/offline states)

## 3. Keychain / secret storage
- Desktop secret storage may use OS keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service) as an extension of the web localStorage encrypted store (packages/secrets, M3-02)
- Keychain integration is optional; localStorage AES-GCM-256 remains the default
- Secrets are never stored plaintext, never logged, never written to project JSON (SECURITY.md:17)
- Keychain access requires explicit user permission; revocation supported (packages/secrets revocation, M3-02)

## 4. Bridge and local plugin
- Desktop bridge builds on M6-07 host plugins and local bridge specification
- Bridge uses authenticated local channel; loopback with origin checks (QUALITY.md:15 threat model)
- No exposed port by default
- Bridge installation via trusted path; inspect version, permissions and compatibility (M6-07)
- Unsupported conversions reported as diagnostics, not silently dropped

## 5. Signing decisions
Code signing is a release-time decision, not an alpha implementation:
- macOS: notarization + Gatekeeper-compatible signing (maintainer decision)
- Windows: Authenticode signing (maintainer decision)
- Linux: distribution-specific signing (maintainer decision)
- No app store claims (PRODUCT.md non-goals; M7-02 explicitly states no app store claims)
- Unsigned builds may be distributed for testing with explicit user warning

## 6. View/task relationship
SCREENS.md view 89 "Desktop file/bridge/update flows" (offline, denied, migration, rollback) maps to M7-01/M7-02. This document covers M7-01 aspects (packaging, keychain, bridge, signing); M7-02 covers install/update/rollback/migration.

## 7. Dependencies satisfied
- M5-05 (Alpha release checklist): done — clean install, release notes template
- M6-07 (Host plugins and local bridge): done — supported host subset, permission and round-trip tests, bridge authenticated

## 8. Known limitations
- Desktop packaging is a specification artifact; no desktop binary built or shipped in alpha (pre-alpha per AGENTS.md)
- Code signing keys not generated or stored in repository (secrets-handling rule)
- No app store distribution (PRODUCT.md non-goals)
- iOS not in scope for M7 (requires Mac for Xcode builds per environment notes)

## 9. Signoff
- Target matrix declared: yes (section 1, [TBD] entries await maintainer)
- Offline files preserved: yes (section 2)
- Keychain integration specified: yes (section 3)
- Bridge and signing decisions specified: yes (sections 4, 5)

Maintainer review required before M7-01 signoff (HANDOFF.md). Link one focused PR with task ID M7-01.

## Next (M7)
- M7-02 Desktop release and update gate (depends M7-01)
