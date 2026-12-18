# M3-02 Evidence — @layouthero/secrets Package

**Backlog Item:** `M3-02` — Implement `@layouthero/secrets` package.
**Depends:** None (new package).
**Status:** Complete

## 1. Package Overview

New workspace package `@layouthero/secrets` at `packages/secrets/`, registered in `pnpm-workspace.yaml`. Provides encrypted at-rest secret storage (Web Crypto API AES-GCM), endpoint security checking, and revocation management. No secrets are ever stored plaintext or logged.

## 2. Files

| File | Purpose |
|------|---------|
| `package.json` | Package manifest (`@layouthero/secrets@0.1.0`, vitest test script, `tsc --noEmit` lint) |
| `tsconfig.json` | Strict TypeScript config with DOM lib (`localStorage`, `crypto`, `btoa`/`atob`) |
| `src/types.ts` | `SecretScope`, `SecretKind`, `SecretEntry`, `SecretDraft`, `SecretResult`, `SecretStore`, `SecretErrorCode`, `SecretError`, `EndpointConfig`, `EndpointCheckResult`, `RevocationEntry` |
| `src/store.ts` | `createEncryptedSecretStore()` — AES-GCM encrypted localStorage store (store/get/list/listByScope/update/revoke/delete/exists/dispose) |
| `src/endpoint.ts` | `createEndpointChecker`, `validateAuthScheme`, `isCredentialLeak` — host/TLS/auth-scheme/blocklist validation |
| `src/revocation.ts` | `RevocationManager`, `createRevocationManager`, `RevocationPolicy` — revoke/revokeByScope/autoRevokeExpired/revocation log |
| `src/index.ts` | Public barrel exports |
| `src/secrets.test.ts` | 23 tests covering store roundtrip, validation, encryption at rest, revocation, endpoint checks, leak detection |

## 3. Key Design

- **Encryption at rest:** AES-GCM (256-bit) via `crypto.subtle`. Master key generated once and stored base64-encoded in localStorage. Each secret gets a random 16-byte salt and 12-byte IV. Only metadata (no plaintext values) is returned by `list()`/`listByScope()`.
- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings. DOM types (`localStorage`, `crypto`, `BufferSource`) available via tsconfig DOM lib.
- **BufferSource casts:** `toBufferSource()` helper casts `Uint8Array` to `BufferSource` for Web Crypto API compatibility.
- **Endpoint checks:** URL host allowlisting, TLS requirement, auth scheme validation, blocklist. `validateAuthScheme(scheme, allowed)` and `isCredentialLeak(value)` for credential scanning.
- **Revocation:** Revocation reasons from allowed list; bulk revoke by scope (project/endpoint); auto-revoke expired or max-age secrets; revocation log with timestamps and revoked-by.

## 4. Verification

```
pnpm --filter @layouthero/secrets lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/secrets test   — vitest: 23 passed (1 file)
pnpm run typecheck                        — 0 errors across all workspaces (core, provider, secrets, renderer, web)
pnpm test                                 — core 104, renderer 21, web 163, provider 30, secrets 23 — all pass
pnpm run build                            — web build OK
```

## Acceptance Criteria

- [x] `@layouthero/secrets` package created and registered in `pnpm-workspace.yaml`
- [x] Encrypted secret store (AES-GCM, localStorage, salt + IV per secret)
- [x] Store/get/list/listByScope/update/revoke/delete/exists/dispose
- [x] Endpoint security checker (host/TLS/auth scheme/blocklist)
- [x] Revocation manager (revoke, revokeByScope, autoRevokeExpired, log)
- [x] Credential leak detection
- [x] 23 unit tests passing
- [x] Typecheck clean across workspace
