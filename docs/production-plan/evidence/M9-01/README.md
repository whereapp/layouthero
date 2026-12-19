# M9-01 — Extension SDK and ecosystem

## Status
**Automated contract tests passed; in-process sandbox only — no OS-level isolation, signed distribution channel or marketplace.** No extension ecosystem claim is made.

## Acceptance (BACKLOG.md: M9-01)
"Sandboxed sample extension, API versioning, permissions and distribution rules." Dependencies: M6-12.

## Implementation
- `packages/platform/src/extensions.ts` — manifest validation (`layouthero-extension-v1`), API semver negotiation (`negotiateExtensionApi`), per-project `ExtensionPermissionRegistry` (install requests only, explicit grant/deny/revoke/revokeAll, update consent, audit log, uninstall), Ed25519 signed packages (`createSignedExtensionPackage` / `verifyExtensionPackage`), JSON message boundary (`safeJsonParse`), untrusted output sanitising, `ExtensionSandbox` with sample extension, proposal approval/apply flow, `unload` for removing loaded state. Activation failure now clears partial loaded state; messages after uninstall return `NOT_INSTALLED`.
- Spec: `docs/production-plan/M9-01-extension-sdk.md`.
- Tests: `packages/platform/src/c7-03.test.ts` (7 tests), `packages/platform/src/m9.test.ts` (M9-01.01). Evidence: `v4-evidence.json` and `docs/competitive/evidence/C7-03/extension-evidence.json`.

## Automated results (Linux x64, node v22.23.5)
- SDK: sample manifest valid, signed sample package valid, tampered code rejected (`CODE_MISMATCH`), host range `^2.0.0` rejected (`INVALID_HOST_RANGE`).
- Scope limiting: with only `project:read` granted the sample registered 0 panels and 0 commands; invoking the command returned `PERMISSION_DENIED`. After granting all requested permissions it registered command `sample.rename-first` and panel `sample.panel`.
- Forced failures: throwing activation returned `ACTIVATION_FAILED` with document unchanged; throwing command returned `COMMAND_FAILED` with document and revision unchanged; manifest with API `2.0.0` rejected with `MAJOR_VERSION_UNSUPPORTED` and document unchanged.
- Remove: `sandbox.unload` and `registry.uninstall` succeeded; 0 commands and 0 panels remained; `sendMessage` and reload after uninstall returned `NOT_INSTALLED`; after all failures, uninstall and forced errors the document JSON and revision were unchanged.
- Earlier C7-03 cases still cover install/update consent, grant/revoke, signed package verification, proposal → owner/editor approval → apply, untrusted output handling and message boundary.

## Pending / not claimed
- The sandbox is an in-process API and JSON boundary, not an OS process/network/filesystem sandbox; no extension marketplace, install UI, distribution channel or signing-key custody policy exists.
- Sample extension is a TypeScript module, not a separately packaged executable.
- Maintainer C6-08 and major-API/distribution decisions remain open.

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
