# SE03 — Prawa do wkładów (contribution rights)

Card: `docs/production-plan/v4/SE.md` §SE03 · M5-03 · P0 · Alfa · requires SE01 (done, commit f824eea).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/permissions/src/contributions.ts` — framework-free contribution
  rights module:
  - `classifyContribution` distinguishes `agpl-only` contributions from
    `separate-permission` contributions. Alternative-offer eligibility requires
    ALL of: separate-permission grant, verified rights (`author-self` or
    `employer-authorized`) and a recorded signed-permission reference.
  - `buildPublicConsentMatrix` / `createContributionRightsStore().publicMatrix()`
    produce the anonymized matrix by selecting public fields only; identity and
    signature data cannot leak into public output.
  - Private records (`privateIdentity`, `signatureData`, `permissionRef`) stay in
    the private store for maintainer/legal use.
- `docs/legal/CLA-DRAFT.md` — **DRAFT, pending maintainer/legal approval**:
  Variant A (individual CLA with alternative-licensing permission), Variant B
  (DCO-style AGPL-only, no relicensing), consent scope, employer/author rights
  verification path, private signature-data handling, open decision gates.
  No legal approval is claimed; CLA-vs-DCO choice remains a maintainer decision.
- Exports added to `packages/permissions/src/index.ts`.

## Commands actually run (real outputs)

```
$ cd packages/permissions && pnpm exec vitest run src/contributions.test.ts
 Test Files  1 passed (1)
      Tests  7 passed (7)

$ cd packages/permissions && pnpm exec tsc --noEmit
(no errors)
```

## Odbiór (acceptance)

Sample PRs are distinguished: `PR#101` (agpl-only, author-self) →
`agplOnly=true, alternativeOfferEligible=false`; `PR#102`
(separate-permission, employer-authorized, permissionRef `cla-2026-014`) →
`alternativeOfferEligible=true`. Test: "Odbiór: sample PRs distinguish AGPL-only
from separate-permission contributions".

Anonymized consent matrix from the synthetic test scenario (SYNTHETIC example
data, not real contributors):

```json
[
  {"contributionId":"PR#101","contributorRef":"contributor-a","grant":"agpl-only","rightsVerification":"author-self","alternativeOfferEligible":false},
  {"contributionId":"PR#102","contributorRef":"contributor-b","grant":"separate-permission","rightsVerification":"employer-authorized","alternativeOfferEligible":true}
]
```

## Próba negatywna (negative)

- Unverified rights → excluded from alternative offer (test).
- Separate permission claimed without a signed reference (missing/blank) → not
  eligible (test).
- AGPL-only contribution never eligible even with verified rights (test).
- Identity (`Real Person Name`, `real.person@example.com`) and synthetic
  signature payload present in private records never appear in
  `JSON.stringify(publicMatrix())`; `permissionRef` is also not published (test).

## Limitations / open gates

- CLA vs DCO choice, final legal text, patent scope, employer template and
  private signature storage: **OPEN — pending maintainer/legal approval**.
- No real contributor data was processed; all fixtures are synthetic.
- No signature collection infrastructure exists yet (requires a hosting/storage
  decision); the module records references to privately held documents only.
