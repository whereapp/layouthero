# M7-02 — Desktop release and update gate

## Status
**Automated update/rollback/migration contract tests passed; no installer, signed build, update feed or release exists.** Maintainer release approval pending; no tag is created or implied.

## Acceptance (BACKLOG.md: M7-02)
"Install/update/rollback and file migration tested; no app store claims." Dependencies: M7-01.

## Implementation
- `packages/platform/src/release.ts` — Ed25519 package signing/verification (`node:crypto`), `createSignedUpdate`, `applySignedUpdate` (target check, downgrade rejection, migration through `migrateWithBackup`, backup before change, rollback on migration/install failure), `failOnProject` interruption option, `rollbackToBackup`, default update check policy disabled (`autoCheck: false`, `networkCalled: false`).
- Spec: `docs/production-plan/M7-02-desktop-release.md`.
- Tests: `packages/platform/src/c7-01.test.ts` (5 tests), `packages/platform/src/m7.test.ts` (M7-02.01). Evidence: `v4-evidence.json` and `docs/competitive/evidence/C7-01/native-host-report.json`.

## Automated results (Linux x64, node v22.23.5)
- For each declared target (`macos-arm64`, `macos-x64`, `windows-x64`, `linux-x64`): a correctly signed update for that target was accepted; a changed package was rejected with `VERIFY_FAILED` and unchanged state; a package for another target was rejected with `TARGET_MISMATCH` and unchanged state.
- Interrupted migration on a copy of two legacy v0 projects: `failOnProject` stopped the second project after one project had migrated; outcome `MIGRATION_FAILED`, `rolledBack: true`, `migratedProjects: 1`, backup preserved and restored state equal to the pre-update state (original project bytes unchanged).
- Successful migration of two v0 projects reported `migratedProjects: 2`; `rollbackToBackup` restored the previous version and both original project strings.
- Earlier C7-01 cases still cover tampered payload (`DIGEST_MISMATCH`), wrong key ID (`KEY_MISMATCH`), downgrade (`DOWNGRADE_REJECTED`), broken project and simulated post-migration install failure (`INSTALL_FAILED`).

## Pending / not claimed
- No real installer/updater binary, code signing, notarization, update endpoint or clean install on any OS; no app store claims.
- Migration was exercised on synthetic v0/v1 fixtures with ephemeral signing keys only; no production keys are stored in the repository.
- Maintainer release approval and C6-08/C7-01 gates remain open.

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
