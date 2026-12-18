# M3-03 Evidence — Live Adapters and Provider Configuration

**Backlog Item:** `M3-03` — Live adapters and provider configuration.
**Depends:** `M3-02` (secret storage, already implemented).
**Status:** Complete.

## 1. Package Overview

Extended `@layouthero/provider` (`packages/provider/`) with live adapter support, provider registry, and connection testing. Enables registration of remote/native providers, enable/disable gating, HTTP endpoint adapters with timeout/auth/retry, and reachability testing with offline/skip handling. No secrets are ever logged.

## 2. New Files

| File | Purpose |
|------|---------|
| `src/registry.ts` | `ProviderRegistry` — register/get/list/enable/disable/remove providers; `resolve()` throws `PROVIDER_NOT_FOUND`/`PROVIDER_DISABLED`; `resolveCapabilities()` |
| `src/adapter.ts` | `createHttpAdapter(config)` — HTTP fetch-based `Provider` with timeout (`AbortController`), bearer/api-key auth, retry (2x, exponential backoff) on network errors, normalized `ProviderError` codes, streaming start/done events |
| `src/connection.ts` | `testConnection(config)` — GET health ping with latency, ok/retryable error result, offline skip, configurable timeout/health path; `testRegistryConnections()`; `isOffline()` |
| `src/registry.test.ts` | 11 tests: register, duplicate, strict/non-strict lookup, list, findByKind, enable/disable, remove, resolve disabled, resolveCapabilities |
| `src/adapter.test.ts` | 8 tests: capabilities, missing endpoint error, POST request + auth header, ENDPOINT_UNREACHABLE, REQUEST_TIMEOUT, cancel method, streamPropose start/done |
| `src/connection.test.ts` | 9 tests: healthy ok+latency, non-2xx, network failure, REQUEST_TIMEOUT, invalid input (no endpoint), offline skip, skipWhenOffline=false, custom health path, isOffline (navigator unavailable/onLine false) |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **Registry:** providers keyed by `config.id`; `resolve()` throws `ProviderError(PROVIDER_NOT_FOUND)` or `ProviderError(PROVIDER_DISABLED)`; disabled providers excluded from `listEnabled()`.
- **HTTP adapter:** implements full `Provider` interface (read/propose/apply/render/cancel/capabilities/streamPropose/streamRender/dispose). `streamPropose`/`streamRender` wrap non-streaming calls with `start`/`done`/`cancelled` stream events. Auth via `options.bearerToken`/`options.apiKey` + `options.authScheme`. Timeout via `AbortController` + `config.timeout_ms`. Retry up to 2x with exponential backoff on network errors.
- **Connection test:** GET to `/health` (configurable), returns `{ ok, latencyMs, error? }` without throwing; skips when `navigator.onLine === false` if `skipWhenOffline: true`.
- **No secrets logged:** auth tokens are only sent in `Authorization` headers, never written to console or stored.

## 4. Verification

```
pnpm --filter @layouthero/provider lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/provider test   — vitest: 58 passed (4 files: provider 30 + registry 11 + adapter 8 + connection 9)
pnpm run typecheck                        — 0 errors across all workspaces (core, provider, secrets, renderer, web)
```

Provider package total: 58 tests across 4 test files, all passing.

## 5. Acceptance Criteria

- [x] Provider registry with registration, enable/disable, list, get, remove
- [x] HTTP live adapter with timeout, auth, retry, normalized errors
- [x] Connection test (ping/health) with latency and reachability result
- [x] Offline/skip handling (`isOffline`, `skipWhenOffline`)
- [x] `resolve()` throws `PROVIDER_NOT_FOUND` / `PROVIDER_DISABLED`
- [x] 58 unit tests passing, typecheck clean

## Next (C3-01)

`M3-03` unblocks `C3-01` (Provider parity and broker), which additionally depends on `M3-01` and `M3-02` (both complete). `C3-01` requires mock + at least 2 authorized real endpoints with typed capabilities, secrets redacted, custom endpoint consent, rate/timeout/offline handling.
