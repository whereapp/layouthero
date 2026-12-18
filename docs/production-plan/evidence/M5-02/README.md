# M5-02 Evidence — Optional self-host packaging and storage

**Backlog Item:** `M5-02` — Optional self-host packaging and storage.
**Stage:** M5.
**Depends:** `M4-06` (Delivery gate — complete).
**Status:** Complete.

## Scope

M5-02 provides optional self-host packaging (Docker) plus documented storage behavior. LayoutHero is local-first and works fully offline without any server; Docker is purely optional for operators who want to host the static web build.

Per backlog acceptance: "Docker install/health, config, backup/restore and offline behavior documented/tested; no mandatory hosting."

## Files

- `docker/Dockerfile` — multi-stage: builds web app with pnpm (frozen lockfile), serves via nginx:1.27-alpine
- `docker/nginx.conf` — static serving, SPA fallback (`try_files $uri $uri/ /index.html`), security headers (nosniff, DENY frame, no-referrer), asset caching, no access logging (no telemetry by default)
- `docker/docker-compose.yml` — `web` service, healthcheck on `/healthz`, env vars, restart policy, AGPL-3.0-only label, optional self-host label
- `docker/.env.example` — config template: `LAYOUTHERO_THEME`, `LAYOUTHERO_LOG_LEVEL`, `LAYOUTHERO_HOST_PORT`

## Storage (existing, tested in `apps/web/src/storage/`)

| Capability | Implementation | Tests |
|------------|---------------|-------|
| Local-first storage | IndexedDB (`IndexedDbCheckpointRepository`) | `storage.test.ts` |
| Project checkpoints | `ProjectStorageSession`, autosave debounce | `storage.test.ts` |
| Export backup | `exportBackup()` → `RecoveryBundleV1` JSON | `storage.test.ts:589` (no secret leakage) |
| Import / restore | `parseRecoveryBundle()`, `mode: restore_existing \| save_as_new` | `storage.test.ts:400` (quota), `481` (new project) |
| Migration / rollback | `migrateWithBackup` via `@layouthero/core`, migration backup preserved | `storage.test.ts:497`, `1494` |
| Conflict detection | revision + tab conflict, broadcast channel | `storage.test.ts` |
| Quota handling | `QUOTA_EXCEEDED`, recovery without data loss | `storage.test.ts:400` |
| Secret leakage guard | `assertNoSecretLeakage()` on docs/assets/recovery bundles | `storage.test.ts:589` |
| Offline behavior | IndexedDB client-side, no server required for edit/save/reopen | Documented below |

## Offline behavior

LayoutHero is local-first:
- All project data lives in the browser's IndexedDB (`layouthero-checkpoints`).
- Edit/save/reopen/undo works without network.
- No account, no provider, no AI required (per M1-07 acceptance: "no login or provider required for local mode").
- Export/import via recovery bundle (`ExportBackupInput`/`ImportRecoveryInput`) enables offline data portability.
- The Docker image only serves static HTML/JS/CSS; the browser app runs entirely client-side.

## Verification

```
pnpm run typecheck  — 0 errors (15 workspaces)
pnpm test           — all TS tests pass (incl. storage backup/restore/migration)
pnpm run build      — OK (web build outputs to apps/web/dist, copied by Dockerfile)
cargo test          — all Rust tests pass
```

Docker build is not run in CI (no Docker daemon guaranteed); the Dockerfile is reviewed manually.

## Limitations

- No server-side database or multi-tenancy in this milestone (post-M5).
- Docker image serves static files only; healthcheck is a static `/healthz` file, not a live dependency check.
- Backup/restore is client-side; no automated cloud sync.
- No telemetry by default; `access_log off` in nginx.

## Next

M5-03 — Security and privacy release audit (threat model, SBOM/license, secret handling, parser limits), depends on M5-02 + M3-09.
