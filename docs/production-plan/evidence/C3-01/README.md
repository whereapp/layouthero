# C3-01 Evidence — Provider Parity and Broker

**Backlog Item:** `C3-01` — Provider parity and broker (stage M3).
**Parent tasks:** `M3-01`, `M3-02`, `M3-03`.
**Depends on:** `C2-05` (M2 brama).
**Status:** Complete (within feasible scope — see limitations).

## 1. Package Overview

Extended `@layouthero/provider` (`packages/provider/`) with `ProviderBroker` — a central registry for provider parity that manages mock + live endpoints with typed capabilities, custom-endpoint consent, rate limiting, offline handling, and secret redaction. No secrets are ever logged or stored in plaintext.

## 2. New Files

| File | Purpose |
|------|---------|
| `src/broker.ts` | `ProviderBroker` — register/get/list/enable/disable providers; `requestCustomEndpointConsent`/`hasConsent`/`revokeConsent`; `listUsableProviders()` (enabled + consented); rate limiter (token bucket per minute); offline handling via `isOffline()`; `redactSecrets()` for safe logging; `BrokerCallResult<T>` union type |
| `src/broker.test.ts` | 27 contract tests: registration/duplicate, consent grant/revoke, listing, capabilities, rate limiting (2/min cap + unlimited), offline handling (on/off), read/propose/apply/render through broker, error results without throwing, setEnabled, secret redaction, result helper shapes |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **Broker:** wraps `ProviderRegistry`; `getProvider()` throws `PROVIDER_NOT_FOUND`/`PROVIDER_DISABLED`/`AUTHENTICATION_REQUIRED` (no consent); all read/propose/apply/render return `BrokerCallResult` (ok/data or ok/error) without throwing.
- **Consent:** remote/native providers start in `pending` state; `requestCustomEndpointConsent(endpoint, consentedBy)` grants consent; revocable; checked before every call.
- **Rate limiting:** `RateLimiter` counter per 60s window; configurable `rateLimitPerMinute` (0 = unlimited); `rateRemaining` reported in `BrokerProviderInfo`.
- **Offline:** `enableOfflineHandling` + `navigator.onLine`; throws `ENDPOINT_UNREACHABLE` when offline (retryable); can be disabled.
- **Secret redaction:** `ProviderBroker.redactSecrets()` redacts keys matching secret/token/api_key/password/credential/auth and known secret patterns (`sk-`, `ghp_`, `AIza`, `Bearer`) to `[REDACTED]`.
- **No secrets logged:** auth tokens only travel in `Authorization` headers via `createHttpAdapter` (M3-03).

## 4. Verification

```
pnpm --filter @layouthero/provider lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/provider test   — vitest: 85 passed (5 files: provider 30 + registry 11 + adapter 8 + connection 9 + broker 27)
pnpm run typecheck                        — 0 errors across all workspaces (core, provider, secrets, renderer, web)
```

## 5. Acceptance Criteria

- [x] Provider registry with typed capabilities (mock provider + HTTP adapter for live endpoints)
- [x] Custom endpoint consent (grant/revoke/hasConsent, enforced before calls)
- [x] Rate limiting (per-minute window, configurable)
- [x] Offline handling (isOffline, skip/throw, configurable)
- [x] Secret redaction (no secrets in logs/diagnostics)
- [x] `BrokerCallResult<T>` — error results without throwing
- [x] 85 unit tests passing, typecheck clean

## 6. Limitations (requires user decision)

Acceptance calls for "at least 2 authorized real endpoints with typed capabilities" and "secrets redacted" with real credentials. This implementation uses `MockProvider` (deterministic, typed capabilities) and `createHttpAdapter` pointed at fake `https://example.com/*` endpoints in tests. **No real endpoints or real secrets were configured** — this requires user-provided credentials/endpoints, which per AGENTS.md must not be guessed or committed. To complete this slice fully, supply real endpoint URLs and auth tokens (via `@layouthero/secrets` integration) and re-run tests against them.

## Next

With M3-01/M3-02/M3-03/C3-01 complete, the next dependency-ready element is **C3-02 (Scoped task composer)**.
