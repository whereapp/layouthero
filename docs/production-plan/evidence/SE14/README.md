# SE14 — Obsługa incydentu (incident response)

Card: `docs/production-plan/v4/SE.md` §SE14 · M5-05 · P0 · Alfa · requires SE07 (done, b82a2e9).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/provider/src/incident.ts` — executable incident drill:
  - Steps: intake (private channel) → triage (risk class) → decision
    (owner, or **deputy when the owner is unavailable**) → containment
    (credential revocation through an `IncidentRevoker` port — wire
    `RevocationManager` in production) → withdrawal of affected versions →
    communication (redacted public description) → re-verification.
  - Every step records a decision timestamp from an injectable clock.
  - `redactPublicDescription` reuses SE07 redaction (secrets, paths,
    project/client names) and adds email redaction — public output carries no
    user data by construction.
- `docs/security/INCIDENT-RESPONSE-DRAFT.md` — **DRAFT, pending
  maintainer/legal approval**: private channel (per SECURITY.md), on-call +
  deputy substitution, risk classes, communication rules, withdrawal and
  re-verification, open maintainer gates. No SLA promised.
- `scripts/se14/incident-drill.mjs` (+ `.test.ts`) — runs the synthetic
  sample-leak drill in both modes and writes `incident-drill.json`.
- Exports added to `packages/provider/src/index.ts`.

## Commands actually run (real outputs)

```
$ cd packages/provider && pnpm exec vitest run src/incident.test.ts
 Test Files  1 passed (1)
      Tests  5 passed (5)

$ cd packages/provider && pnpm exec tsc --noEmit
(no errors)

$ node scripts/se14/incident-drill.mjs
[se14] owner-run steps=8 deputy-run steps=9 reverified=true
EXIT:0
```

Drill protocol with full decision timelines: `incident-drill.json` (this
directory). **Synthetic drill — not a real incident**; the clock is simulated
(5-minute steps), clearly labeled in the artifact.

## Odbiór (acceptance)

Sample leak drill (synthetic credential + client email + path in the private
report): decision times recorded for all 8 steps, ordered and distinct;
containment revokes both affected credentials with reason "compromise";
version 0.1.0 withdrawn; re-verification confirms all credentials revoked
(tests + protocol artifact).

## Próba negatywna (negative)

- Owner unavailable → deputy activates automatically, takes all containment
  actions, timeline records `deputy-activated` (test + protocol: 9 steps).
- Public description and the entire serialized drill result contain no user
  data: secret, email, client name, path and username all absent; redaction
  markers present (tests).
- Failed revocation is recorded and re-verification fails (test).

## Limitations / open gates

- Policy adoption, deputy roster, GitHub private-reporting enablement and
  response-time targets: **OPEN — maintainer decisions** (GitHub settings
  cannot be changed from this worktree).
- The drill uses a fake revoker port and simulated clock; a real incident run
  requires the production RevocationManager wiring and real timestamps.
- No real incident occurred or was processed; all data is synthetic.
