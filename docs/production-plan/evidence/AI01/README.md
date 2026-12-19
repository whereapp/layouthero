# AI01 Evidence — Model lokalny (local model profile)

- **Card:** AI01 · M3-03 · P0 · Alfa
- **Base SHA:** `65236f3` (all work below is on top of it)
- **Scope implemented:** local provider profile with explicit loopback endpoint and explicit address allowlist; capability detection by probing `GET /capabilities` on the local model; image-input gating for text-only models; connection registry (`ProviderConnectionLog`) for probes, local calls and blocked cloud fallbacks; consent-only cloud fallback.
- **Files:**
  - `packages/provider/src/local.ts`
  - `packages/provider/src/connection-log.ts`
  - `packages/provider/src/types.ts` (`ProviderImageInput`, optional `images`)
  - `packages/provider/src/errors.ts` (`UNSUPPORTED_CAPABILITY`, `LOCAL_ENDPOINT_NOT_ALLOWED`, `LOCAL_ENDPOINT_NOT_LOOPBACK`)
  - `packages/provider/src/index.ts`
  - `packages/provider/src/ai01.test.ts`

## Test inputs

- Fake local HTTP provider: Node `http.createServer` bound to `127.0.0.1:0` (ephemeral loopback port only). `GET /v1/capabilities` returns model capabilities; `POST /v1/propose` returns a deterministic proposal. No real model service is contacted and there are no external network calls.
- Profile allowlist: the exact `127.0.0.1:<port>` address returned by the test server.
- Fake cloud provider: deterministic `MockProvider` wrapped with a call counter and declared `supports_images` metadata.
- Images: 1×1 synthetic PNG base64 (no user data).

## Odbiór (acceptance) — expected vs actual

**Expected:** with the public network disconnected (`navigator.onLine = false`), a text task runs on the permitted local model; the connection registry records probe + local propose and no cloud call.

**Actual (test `AI01 — allowed local model run with disconnected public network`):**
- `gateway.propose` returns `ok: true`, `via: "local"`, `cloud_fallback: "not_needed"`.
- Fake local server received 1 × `POST /v1/propose`.
- Fake cloud provider call count = 0.
- Connection registry actions asserted as exactly `["capability_probe:ok", "propose:ok"]`, all `kind: "local"`, endpoints on `http://127.0.0.1:<port>`.
- Capability detection test: text-only probe yields `supports_images: false`, `media_inputs: ["text"]`, `max_context_tokens: 2048`, `detected_from: "probe"`.

## Próba negatywna (negative) — expected vs actual

**Expected:** a text-only model cannot receive images, and there is no cloud switch without explicit consent.

**Actual:**
- Text-only local model + image request, no cloud consent → `ok: false`, `error.code: UNSUPPORTED_CAPABILITY`, `cloud_fallback: "not_consented"`; fake local server received **0** `POST /v1/propose`; fake cloud call count **0**; connection log contains `propose/blocked/image_input_unsupported` (local) and `fallback/blocked/cloud_fallback_requires_consent` (cloud).
- Explicit consent test: after `grantCloudFallbackConsent("owner-1")`, the image request goes to cloud only; local server still receives **0** `POST /v1/propose`; fake cloud receives 1 call; log contains `fallback/ok`.
- Revoked consent test: local fails (HTTP 500), consent was granted then revoked → `ok: false`, `cloud_fallback: "consent_revoked"`, cloud call count 0, local propose received 1 call.
- Allowlist test: loopback endpoint not in allowlist rejected with `LOCAL_ENDPOINT_NOT_ALLOWED` before any `fetch` (fetch spy not called).
- Non-loopback endpoint (`https://api.example.com/v1`) rejected with `LOCAL_ENDPOINT_NOT_LOOPBACK` before any `fetch`.

## Commands run and real output

```
$ pnpm --filter @layouthero/provider lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/provider test
 ✓ src/ai01.test.ts (8 tests)
 Test Files  7 passed (7)
      Tests  106 passed (106)
```

`packages/provider/src/ai01.test.ts`: 8 tests passed.

## Limitations and open gates

- Capability detection is a simple `GET /capabilities` probe against the configured local base URL. No real local model runtime (Ollama/LM Studio) was started or tested; the local server is a deterministic test fixture.
- The local HTTP transport is plain loopback HTTP(S); TLS/auth for local bridges is not implemented.
- Consent is in-memory in `LocalModelGateway`; persistence/UI for consent is OPEN.
- Offline public-network detection in the gateway uses `navigator.onLine` fallback; true OS-level network isolation was not simulated by the test harness (only the test fixture and `navigator.onLine=false`).
- Real model quality, latency and resource use are not measured.
