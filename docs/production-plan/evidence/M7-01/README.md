# M7-01 — Desktop packaging and OS integrations

## Status
**Automated contract tests passed; native host builds NOT BUILT; per-OS human/hardware gates pending.** No tag, installer or OS release is implied. Parent gate C6-08 remains `NO-GO TODAY — PENDING MAINTAINER`.

## Acceptance (BACKLOG.md: M7-01)
"macOS/Windows/Linux target matrix, offline files, keychain, bridge and signing decisions." Dependencies: M5-05, M6-07.

## Implementation
- `packages/platform/src/nativeHost.ts` — host adapter contract (`validateHostAdapter`: native UI, no WebView, accessibility, keychain permission, local MCP, signing/notarization), capability matrix, offline host session, local MCP proposal → owner approval → apply loop, project storage port, keychain permission gate with redacting audit log.
- `packages/platform/src/nativeHost.ts` (V4 M7-01.01/M7-01.02) — `createLocalFileAccess`, `createFileBackedHostSession`, `openFileBackedHostSession` (file permission denial keeps an in-memory draft and retry saves it; keychain denial does not mutate the draft), `validateProjectPath` (Unicode paths, traversal/absolute/Windows reserved names), `platformShortcuts` (Cmd on macOS, Ctrl on Windows/Linux), `validateLocalBridgeEndpoint` (loopback only), `targetVerificationMatrix` (unmeasured targets stay `NOT_MEASURED`).
- `packages/platform/src/release.ts` — per-OS release gate (`evaluateOsReleaseGate`) and target matrix `HOST_TARGET_ORDER`.
- Spec: `docs/production-plan/M7-01-desktop-packaging.md`.
- Tests: `packages/platform/src/c7-01.test.ts` (5 tests), `packages/platform/src/m7.test.ts` (M7-01.01 and M7-01.02). Evidence: `v4-evidence.json` and `docs/competitive/evidence/C7-01/native-host-report.json`.

## Automated results (Linux x64, node v22.23.5)
- Local file host on a Unicode path (`projekty/项目-日本語.lhproj`): denied open returned `FILE_PERMISSION_REQUIRED` and was audited; with permission opened at revision 1, edited, persisted and reopened at revision 2 with geometry preserved; after permission revocation the edit stayed as a draft and `saveDraft()` persisted it after permission was restored; keychain denial returned `KEYCHAIN_PERMISSION_REQUIRED` without changing the draft or document.
- Per-target contract checks for `macos-arm64`, `macos-x64`, `windows-x64`, `linux-x64`: Unicode path accepted, traversal and absolute paths rejected, Windows reserved names/trailing chars rejected; 6 unique shortcuts per target with `Meta` on macOS and `Control` on Windows/Linux (`Meta+Shift+Z` vs `Control+Y`); loopback bridge accepted, LAN host rejected (`NON_LOOPBACK_REJECTED`), non-HTTP scheme rejected (`INSECURE_SCHEME`), invalid endpoint rejected; adapter valid for every target.
- Common render: Rust WASM renderer projected the fixture deterministically on Linux (`layoutContentHash` equal across two runs, `status: "RAN"`); the hash is recorded for every target as the shared renderer contract. Per-OS native render remains `NOT_MEASURED`.
- All four OS release gates are `BLOCKED` (native build, signing; macOS also notarization; missing manual accessibility). `targetVerificationMatrix` marks every target `NOT_MEASURED`.

## Pending / not claimed
- No native macOS/Windows/Linux host binary, installer, signed or notarized package exists. No real per-OS Unicode path, shortcut, bridge or native render run was made.
- Maintainer decisions on packaging tools, signing identities, bridge plugin and release priority remain open (spec `[TBD]` fields unchanged).
- No manual accessibility pass, independent clean install or maintainer release approval.
- MCP loop is local and in-process (`read_document`, `propose_node_update` only).

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
