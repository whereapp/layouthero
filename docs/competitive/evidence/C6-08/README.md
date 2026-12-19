# C6-08 — Competitive beta decision

Status: **NO-GO TODAY — PENDING MAINTAINER DECISION.** No beta label, tag or release is authorized. No approval has been signed.

## Files

- [`beta-go-no-go.md`](beta-go-no-go.md) — decision brief with parent gates, K01–K14 status, conditions for GO and unsigned maintainer decision block.
- [`claims-register.json`](claims-register.json) — allowed-with-qualifiers claims and explicitly NOT ALLOWED claims (speed, quality superiority, commercial traction, beta release, blanket accessibility certification).

## Decision basis

- C6-01…C6-06 automated package evidence is present; tests and lint pass for the touched packages (verified 2026-12-19).
- C6-07 is **partial**: candidate objective preflight 24 briefs x 3 = 72 checks passed on brief/prototype graphs only. Full artifacts: 0. Blinded human raters: 0/3. Comparator lanes: 0. Partner interviews: 0/5. Paired verdict: `INCONCLUSIVE — NOT EVALUABLE`.
- Open human/independent gates remain: manual keyboard/AT, 12-user onboarding trial, C4-03/C4-05 signoffs, independent clean install, K14 partner trial, C6-05 ADR maintainer approval, missing frozen visual fixture assets, and maintainer release approval.
- K07/K08/K12/K13 rely on separate existing evidence (C5-03, C3-04, C6-05) and are not re-measured here.

## Rule for the maintainer

A GO decision requires completion of the conditions listed in `beta-go-no-go.md`. If relative benchmark metrics fail, reduce scope or refine and repeat the trial; do not claim market superiority. K14 informs a paid-service decision separately. This file and the decision block do not imply approval.
