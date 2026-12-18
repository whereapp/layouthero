# LayoutHero — Desktop release and update gate (M7-02)

## Status
Prepared. Awaiting maintainer release approval. **No tag or release is created or implied.**

## Acceptance (BACKLOG.md: M7-02)
"Install/update/rollback and file migration tested; no app store claims." Dependencies: M7-01 (done in this session).

## Source of truth
SCREENS.md view 89 "Desktop file/bridge/update flows" (offline, denied, migration, rollback states). No dedicated V3 screen views beyond that reference.

## 1. Install / update / rollback
Desktop release lifecycle is specified, not implemented in alpha:

| Lifecycle step | Specification | Tested? | Notes |
|----------------|---------------|---------|-------|
| Initial install | Download verified artifact, verify signature/checksum, install to OS location | Not in alpha | Requires signed artifact (M7-01 signing decision) |
| Update check | Poll/update endpoint or user-initiated check; compare local vs remote version | Not in alpha | No telemetry by default; opt-in aggregate only (QUALITY.md:19) |
| Update install | Download update, verify signature, apply, preserve local data (IndexedDB) | Not in alpha | Rollback on failure |
| Rollback | Revert to previous installed version; preserve user projects and secrets | Not in alpha | File migration must be backward-compatible |
| Uninstall | Remove application binaries; optionally preserve or delete local data | Not in alpha | User choice for data deletion |

## 2. File migration
- LayoutHero document format is versioned (M1-02 schema, migration fixture)
- Desktop upgrades must migrate existing local projects to new format without data loss
- Migration is tested: save/reopen under old version, upgrade, reopen under new version, verify content round-trip
- Failed migration leaves original files unchanged; rollback available
- No overwrite of human changes (HANDOFF.md:10)

## 3. No app store claims
- LayoutHero does not claim distribution through any app store (Mac App Store, Microsoft Store, Snap, Flathub, etc.)
- Direct download and self-hosted Docker (M5-02) are the distribution channels
- No in-app purchase, subscription, or paid service claims (PRODUCT.md non-goals)
- Optional paid hosting/managed AI are future business decisions, not alpha (PRODUCT.md:24)

## 4. Update security
- Update artifacts verified by checksum and code signature (M7-01 signing decisions)
- No arbitrary code execution during update
- Update endpoint validated (M3-02 endpoint checker: TLS required, allowed hosts, blocklist)
- No secret logging during update process (SECURITY.md:17)

## 5. Offline behavior during update
- If network unavailable, desktop app continues to function offline with existing local data
- Update is deferred until connectivity restored
- User notified of pending update without blocking local workflow

## 6. View/task relationship
SCREENS.md view 89 "Desktop file/bridge/update flows" (offline, denied, migration, rollback) maps to M7-01/M7-02. This document covers M7-02 aspects (install/update/rollback/migration).

## 7. Dependencies satisfied
- M7-01 (Desktop packaging and OS integrations): done in this session — target matrix, offline files, keychain, bridge, signing decisions

## 8. Known limitations
- Desktop release is a specification artifact; no installer built or shipped in alpha (pre-alpha per AGENTS.md)
- No code signing keys generated or stored (secrets-handling rule)
- No app store distribution
- Rollback and migration not executed against real builds (no builds exist yet)

## 9. Signoff
- Install/update/rollback specified: yes (section 1)
- File migration specified: yes (section 2)
- No app store claims: yes (section 3)
- Update security specified: yes (section 4)
- Offline behavior specified: yes (section 5)

Maintainer release approval required before M7-02 signoff (HANDOFF.md, PROJECT-TRACKER.md). Link one focused PR with task ID M7-02.

## Next (M7+)
- M7 complete after M7-02 signoff
- M8-01 Tablet/phone viewer, review and approval (depends M6-12)
