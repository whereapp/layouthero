# C7-01 — Native macOS first host then supported Windows/Linux

Status: **automated contract evidence complete; native host binaries NOT BUILT.** No desktop release, beta or OS-specific claim is made. C6-08 remains **NO-GO TODAY — PENDING MAINTAINER**, so C7-01 stays gated.

## Scope

Parent tasks: M7-01, M7-02. Acceptance: actual native UI without WebView, host SDK, accessibility, offline local edit and MCP, signed update/recovery, Sketch lane on Apple Silicon (measured), each OS separately gated.

## Code

- `packages/platform/src/nativeHost.ts` — host adapter contract (`validateHostAdapter`), capability matrix, offline host session over `@layouthero/core` `DocumentStore`, local MCP proposal → explicit owner approval → apply loop, project storage port, keychain access gate with permission and redacting audit log.
- `packages/platform/src/release.ts` — Ed25519 package signing/verification (`node:crypto`), update manifest/archive verification, target and downgrade checks, project migration through core `migrateWithBackup`, backup-before-change and rollback on migration/install failure, per-OS release gate, update-check policy disabled by default.
- Tests: `packages/platform/src/c7-01.test.ts` (5 tests). Evidence generated: `docs/competitive/evidence/C7-01/native-host-report.json`.

## Real automated results (Linux x64, node v22.23.5)

- Adapter contract cases (8): valid macOS arm64/Linux accepted; WebView rejected (`WEBVIEW_NOT_ALLOWED`); non-native UI rejected (`NATIVE_UI_REQUIRED`); missing accessibility capability rejected (`ACCESSIBILITY_GAP:keyboardReachable`); unsigned Linux rejected (`SIGNING_PENDING`); unsigned macOS rejected (`SIGNING_PENDING`, `NOTARIZATION_PENDING`); keychain without required permission rejected (`KEYCHAIN_CONTRACT`).
- Offline local edit: `UpdateNode` geometry applied (revision 2), persisted to storage, reopened with revision 2 and geometry preserved, undo restored original, redo restored edit.
- Local MCP loop: `read_document` worked; `propose_node_update` created a pending proposal; document stayed at revision 2 before approval; unapproved apply blocked (`APPROVAL_REQUIRED`); non-owner approval blocked (`APPROVER_NOT_OWNER`); owner approval accepted; apply worked (revision 5 after edit/undo/redo), persisted after reopen.
- Keychain: without permission denied (`KEYCHAIN_PERMISSION_REQUIRED`); with permission secret round-tripped; 4 audit entries; secret absent from audit log and project JSON.
- Signed updates: valid update 0.1.0 → 0.2.0 accepted with backup; tampered payload rejected (`DIGEST_MISMATCH` → `VERIFY_FAILED`, state unchanged); wrong key ID rejected (`KEY_MISMATCH`); wrong target rejected (`TARGET_MISMATCH`); downgrade rejected (`DOWNGRADE_REJECTED`); broken project rejected (`MIGRATION_FAILED`, rolled back, original preserved); simulated post-migration install failure rejected (`INSTALL_FAILED`, rolled back); legacy v0 project migrated (1 project); explicit rollback restored backup; update check policy `autoCheck: false`, `networkCalled: false`.
- Per-OS release gates: macOS arm64 with full evidence → `OPEN`; missing notarization → `BLOCKED`; unsigned Windows → `BLOCKED` (`code-signing`); Linux missing manual accessibility → `BLOCKED` (`manual-accessibility`). Each target is gated separately.

## Pending / not claimed

- `nativeTargets`: all four targets report `buildStatus: "NOT BUILT"`, `nativeUiBuilt: false`, `signed: false`, `testedOnThisHost: false`. No actual native UI, macOS/Windows/Linux app binary or installer exists.
- `sketchLaneAppleSilicon`: `status: "PENDING HARDWARE"`, `measured: null` — no Apple Silicon runner or Sketch comparison lane was available; no timing/quality claim is made.
- No macOS/Xcode, Windows/Authenticode or Linux distribution signing; no independent clean install; no manual accessibility pass; no maintainer release approval.
- `node:crypto` Ed25519 signing is tested with ephemeral test keys only. No production signing keys were generated or stored in the repository; runtime keychain in tests is an in-memory port.
- The MCP loop is local and in-process (tools `read_document` and `propose_node_update` only); no network transport, hosted MCP server or real OS keychain was exercised.

## Reproduce

```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```

Or after any package change: `pnpm install --offline --ignore-scripts` at the repository root.
