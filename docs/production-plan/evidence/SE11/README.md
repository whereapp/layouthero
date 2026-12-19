# SE11 — Dostęp do usług (service access)

Card: `docs/production-plan/v4/SE.md` §SE11 · M5-03 · P0 · Alfa · requires AI08 (context origin; M3-06 material exists at base).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/secrets/src/endpoint.ts` — hardened endpoint checker:
  - **T-12 fixed**: `check()` now consults the block map by hostname; any URL
    on a blocked host is denied; `unblock` restores access.
  - **T-03 fixed for IP literals**: cloud metadata hosts
    (`169.254.169.254`, `fd00:ec2::254`, `metadata.google.internal`,
    `metadata`) are **always** blocked; private/local addresses (loopback,
    10/8, 172.16/12, 192.168/16, link-local, CGNAT, ULA, localhost names) are
    blocked unless an explicit local profile sets `allowPrivateNetwork`.
  - New exports `isMetadataHost`, `isPrivateNetworkHost`;
    `EndpointConfig.allowPrivateNetwork` added (optional, default false).
- `packages/secrets/src/serviceAccess.ts` — per-client service gateway:
  - Profiles separate client permissions (`allowedHosts`, TLS, local opt-in,
    optional `localModelUrl` allowed only for that profile).
  - `authorizeRedirect` re-checks every redirect target against the profile
    (address-change check); out-of-scope redirects return
    `stripAuthorization: true, haltData: true`.
  - `revokeClient` ends the session immediately; further requests/redirects
    are denied.
- `packages/secrets/src/endpoint.test.ts` — the two tests that documented the
  T-12/T-03 gaps now assert the enforced behavior (intentional, card-driven
  behavior change; noted in M5-03 evidence).

## Commands actually run (real outputs)

```
$ cd packages/secrets && pnpm exec vitest run
 Test Files  5 passed (5)
      Tests  57 passed (57)

$ cd packages/secrets && pnpm exec tsc --noEmit
(no errors)

$ cd packages/provider && pnpm exec vitest run     # regression check
 Test Files  7 passed (7)
      Tests  107 passed (107)
```

## Odbiór (acceptance)

- Allowed local model (`http://127.0.0.1:11434/v1`) works **only** for the
  profile that declares it (`editor-local`); the remote profile is denied the
  local endpoint, and the local profile is denied the remote provider host
  (test).
- Revocation ends the session: `isActive=false`, subsequent authorize and
  redirect calls denied with "no active session" (test).
- In-scope redirects keep data and headers (`stripAuthorization=false`,
  `haltData=false`) (test).

## Próba negatywna (negative)

- Redirect `https://api.provider.example/v1 → https://evil.example.com/steal`
  → denied, Authorization stripped, data halted (test).
- Redirects to metadata / loopback / private IPs → denied + halted, even for
  the local profile (metadata always blocked) (test).
- Lookalike host (`api.provider.example.evil.com`) → denied (test).
- Blocked host: every path denied until unblock (test).
- Unknown client cannot start a session (test).

## Limitations / open gates

- SSRF protection covers IP literals and known metadata hostnames. DNS names
  that resolve to private/metadata addresses (DNS rebinding) require a runtime
  resolver check at connection time — **OPEN** (needs the actual transport
  layer; no network is performed in these modules/tests).
- The gateway is policy-only; wiring it into the provider adapter's real
  fetch path (and enforcing header stripping at the transport) is integration
  work for the provider connection layer.
- Behavior change is intentional: endpoints on private IPs that previously
  passed the default checker now require an explicit local profile.
