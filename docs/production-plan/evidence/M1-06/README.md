# M1-06 Evidence — Local IndexedDB Storage and Recovery

## Scope Implemented
- `apps/web/src/storage/types.ts` — storage schema constants (`STORAGE_SCHEMA_VERSION = 1`, `RECOVERY_BUNDLE_VERSION = 1`), error codes (`StorageError`, `StorageErrorCode`), record/session/recovery types.
- `apps/web/src/storage/serialization.ts` — strict `@layouthero/core` integration (`validateStrict`, `toJson`, `parseDocumentJson`, `migrateWithBackup`, `FORMAT_VERSION`, `MAX_DOCUMENT_BYTES`), `createBlankDocument`, `buildRecoveryBundle`, `parseRecoveryBundle`, and `assertNoSecretLeakage`.
- `apps/web/src/storage/indexedDbRepository.ts` — `IndexedDbCheckpointRepository` implementing transactional IndexedDB persistence (`projects` + `checkpoints` stores), CAS `expectedRevision` with `TAB_CONFLICT` vs `REVISION_CONFLICT` distinction, explicit `open`/`reopen`/`save`/`commit`/`readRevision`/`listProjects`/`renameProject`/`deleteProject`/`recover`/`exportBackup`/`importRecovery`, `BroadcastChannel` peer notifications, `onversionchange`/`onblocked` handling, and rollback survival on `tx.onabort` / `QuotaExceededError`.
- `apps/web/src/storage/projectSession.ts` — `ProjectStorageSession` managing dirty state, debounced autosave (`500ms` default), explicit flush/save, reopen, failure state (never reports `clean` on failure), and single-project recovery export without losing current or committed snapshots.
- `apps/web/src/storage/index.ts` — public barrel exports for M1-07 and M1-10.

## Verification Distinction: Real Browser vs Simulation

### 1. Real Browser Verification (Chromium `chromium_headless_shell` + real Blink `window.indexedDB` & `window.BroadcastChannel`)
Command: `node apps/web/src/storage/__tests__/chromium.e2e.mjs` with Playwright and its Chromium browser available. To use a separate installation, set `PLAYWRIGHT_PATH` to its package path. Set `CHROMIUM_PATH` only when using a specific installed Chromium binary.
Artifact: `docs/production-plan/evidence/M1-06/chromium-indexeddb-report.json`

Verified in real Chromium against Vite dev server:
- **Save & real `page.reload()` reopen**: Created project, mutated via `@layouthero/core` `DocumentStore.applyBatch`, saved revision 2, reloaded Tab A (`pageA.reload()`), reopened from real Blink IndexedDB and confirmed `revision: 2`, `title: "Chromium E2E Project"`, `nodeNames: ["Hero Frame"]`.
- **Two-tab conflict across two real browser tabs (`pageA`, `pageB`)**:
  - `pageA` committed revision 3; `pageB` received real `BroadcastChannel` notification (`revision: 3`).
  - `pageA` stale same-tab `expectedRevision: 2` returned `REVISION_CONFLICT`.
  - `pageB` cross-tab `expectedRevision: 2` returned `TAB_CONFLICT` with `currentRevision: 3` and `currentWriterTabId: "chromium-tab-a-2"`.
  - Concurrent `Promise.all` commit race at `expectedRevision: 3` between `pageA` and `pageB` serialized in real Blink IndexedDB: 1 winner (`revision: 4`) and 1 `TAB_CONFLICT`.
- **Native Blink `IDBTransaction.abort()` rollback**: Aborted real `readwrite` transaction inside `onBeforeCommit` -> returned `TRANSACTION_ABORTED`, reloaded `pageA`, reopened and confirmed `revision: 4` / `"Race Winner A"` intact.
- **Fault-injected `QuotaExceededError` & Recovery Export in Chromium**: Threw `DOMException("QuotaExceededError")` inside `onBeforeCommit` (because headless Chromium's native disk quota is multi-GB and cannot be safely exhausted in CI):
  - `ProjectStorageSession.save()` returned `QUOTA_EXCEEDED`, kept `dirty: true` and `status: "error"`.
  - `exportRecovery()` exported a single-project `RecoveryBundleV1` preserving `"Unsaved During Quota Failure"` without losing either the in-memory snapshot or the committed IDB snapshot (`"Race Winner A"`), and without copying unrelated project `"proj-other"` or `window.localStorage` (`"unrelated_api_key"`).
  - `importRecovery({ mode: "save_as_new" })` restored the recovery bundle into `"proj-e2e-recovered"` (`revision: 1`).

### 2. Vitest Unit & Simulation Suite (`jsdom` + `MockIndexedDbEnvironment`)
Command: `pnpm run typecheck && pnpm test && pnpm run build`
- `apps/web/src/storage/storage.test.ts` (9/9 passed): uses `apps/web/src/storage/__tests__/mockIndexedDb.ts` (in-memory IDB simulation without adding `fake-indexeddb`) to deterministically cover strict `@layouthero/core` rejection (dangling refs, NaN geometry, project mismatch), legacy v0 migration via `migrateWithBackup`, checkpoint fallback recovery when primary record is corrupted, `QuotaExceededError` at `put()` and commit time, `tx.abort()` rollback, secret/credential rejection, single-project export isolation, and `vi.useFakeTimers()` autosave debounce/flush.
- Full workspace checks after final edit:
  - `packages/core`: 46 tests passed
  - `packages/renderer`: 11 tests passed
  - `apps/web`: 49 tests passed (40 `App.test.tsx` + 9 `storage.test.ts`)
  - `pnpm run build`: `tsc -b && vite build` succeeded

## UI Integration Limitation (Handoff to M1-07)
- Existing UI routes (`apps/web/src/routes/Projects.tsx`, `NewProject`, `Design.tsx`) intentionally keep create/open/rename/delete/save actions disabled/unwired in M1-05 until M1-07 ("Projects and local onboarding").
- `apps/web/src/storage` provides ready-to-wire APIs directly consumable by M1-07 and M1-10: `createCheckpointRepository`, `createProject`, `open`, `reopen`, `listProjects`, `renameProject`, `deleteProject`, `commit`/`save`, `recover`, `exportBackup`, `importRecovery`, and `createProjectSession`.

## Session queue follow-up

The session serializes concurrent saves and opens, coalesces callers and requires explicit discard before replacing unsaved edits. Five additional deterministic tests cover concurrent callers, edits during an in-flight save or reopen, and throwing listeners. The focused storage suite (14 tests), TypeScript check and real Chromium IndexedDB scenario passed again after the change. The Chromium quota failure uses fault injection, while the two-tab write race and transaction abort use native browser transactions.
