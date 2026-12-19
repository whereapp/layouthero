# SE06 — Prywatność (privacy data-flow register)

Card: `docs/production-plan/v4/SE.md` §SE06 · M5-03 · P0 · Alfa.
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/secrets/src/dataFlows.ts` — framework-free privacy register + gate:
  - `defaultDataFlowRegister()` maps the 7 actual categories at this revision:
    local-project, local-secrets, provider-request, diagnostics, logs, backups,
    telemetry (absent). Each record names recipient, purpose, verifiable basis,
    retention and a concrete deletion mechanism.
  - `validateFlowRecord` rejects records missing recipient/basis/deletion/etc.
  - `createDataFlowGate` — `canShare`/`share` deny unknown flows before sharing;
    disabled flows never share; provider-request/diagnostics/telemetry are off
    by default; `reviewReport()` exposes recipient + basis + deletion per category.
- `docs/security/privacy-data-flows.md` — the register table and enforced rules.
  User-facing privacy policy text is explicitly **DRAFT — pending
  maintainer/legal approval**; no compliance claim is made.
- Exports added to `packages/secrets/src/index.ts`.

## Commands actually run (real outputs)

```
$ cd packages/secrets && pnpm exec vitest run src/dataFlows.test.ts
 Test Files  1 passed (1)
      Tests  7 passed (7)

$ cd packages/secrets && pnpm exec tsc --noEmit
(no errors)
```

## Odbiór (acceptance)

For every category the register indicates recipient, basis-to-verify and
deletion path: test "Odbiór: every category has recipient, verifiable basis and
deletion path" asserts all 7 categories and non-empty fields, and that every
record passes `validateFlowRecord`. Deletion paths reference real mechanisms
(`SecretStore.delete`/`deleteByScope`, project delete, consent withdrawal —
the latter implemented in SE07).

## Próba negatywna (negative)

- Unknown flow (`unknown-exfiltration`) → `canShare=false`, `share` denied with
  "unknown data flow … disabled before sharing"; cannot be enabled (test).
- Disabling `local-project` blocks sharing until re-enabled (test).
- Incomplete record (empty basis/deletion) cannot be registered (test).
- Telemetry absent/off by default; provider requests require explicit enable (test).

## Limitations / open gates

- User-facing privacy policy, GDPR-style disclosures and processor agreements:
  **OPEN — pending maintainer/legal approval** (legal text).
- Cloud/account data flows (SE08/CL) do not exist at this revision and must be
  registered before any cloud feature ships.
- Provider-side retention/deletion is governed by the chosen provider's policy
  (external); the register documents this rather than claiming control.
