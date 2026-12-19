# C6-08 — Competitive beta go/no-go

Status: **NO-GO TODAY — PENDING MAINTAINER DECISION AND OPEN HUMAN/COMPARATOR GATES.**

This document is a decision brief for the maintainer. It is not an approval and does not authorize a beta, tag, release or public comparative claim. No decision has been signed.

Date prepared: 2026-12-19. Repository HEAD: `19189f4c6f05c99c60069ba88882b9d0ac9f7777` (uncommitted work present).

## 1. Decision summary

| Item | State |
|---|---|
| Automated C6-01…C6-06 evidence | Present; package tests and lint pass for core/proposal/quality/handoff/permissions/renderer (verified 2026-12-19) |
| C6-07 competitive benchmark | **PARTIAL** — candidate objective preflight only (24 briefs x 3); 0 full artifacts, 0/3 blinded raters, 0 comparator lanes, 0/5 partners |
| Competitive beta claims | **NONE** — no time, quality, repair-burden, cost or market claim is supported |
| Beta release label | **NOT AUTHORIZED** — remains alpha candidate `CANDIDATE PENDING HUMAN GATES` (C5-04) |
| Maintainer decision | **PENDING — no signature** |

Recommended disposition: **NO-GO for competitive beta now.** Keep the current alpha-candidate posture. Do not create a tag or publish. If relative metrics fail after later trials, reduce scope/refine and repeat; do not replace a failed comparison with a superiority claim. K14 informs a paid-service decision separately and is not evidence for beta quality.

## 2. Parent gates and K01–K14 status

| Gate / metric | Status | Evidence or blocker |
|---|---|---|
| C6-01 structured brief and Product Map | Automated evidence present | `docs/competitive/evidence/C6-01/` — 6 pilot fixtures, 100% critical pairs on brief graph; brief stored only in localStorage, no export/MCP |
| C6-02 parallel exploration | Automated evidence present | `docs/competitive/evidence/C6-02/` — 3 directions, merge/rejection/conflict logic; document-operation level, no UI claim |
| C6-03 coverage and prototype | Automated evidence present | `docs/competitive/evidence/C6-03/` — 6 pilots, 100% critical/100% total on brief graph; 12 unreachable non-critical warnings; spec-level only |
| C6-04 component mapping and Git handoff | Automated evidence present | `docs/competitive/evidence/C6-04/` — temp fixture repo only; no real GitHub PR/push; views 63/65 not wired |
| C6-05 collaboration and team control | Automated evidence present; ADR proposed | `docs/competitive/evidence/C6-05/` — 5/5 traces, 38/38 threat cases; in-memory single process, no transport/auth/UI; ADR **pending maintainer approval** |
| C6-06 precision extension | Automated evidence present | `docs/competitive/evidence/C6-06/` — 43/43 tests, real WASM/native; vector model not in core document; boolean polygon subset only |
| K01 critical pairs/actions | PARTIAL | 100% critical and 100% total on brief/prototype graph for 24 briefs x 3; rendered artifact coverage not measured |
| K02 accepted end-to-end trials | NOT EVALUATED | 0 full end-to-end trials |
| K03 time to accepted output | NOT EVALUATED | No full trials or competitor runs |
| K04 blind quality | NOT EVALUATED | 0/3 blinded raters; `ratings.json` empty |
| K05 human repair burden | NOT EVALUATED | No repair sessions |
| K06 context and spend | NOT EVALUATED | No provider calls or observable cost |
| K07 layout/viewport | SEPARATE EVIDENCE | C5-03 report records explicit gaps (WebKit failure, 768/390 not measured, unmatched GPU workload) |
| K08 local integrity | SEPARATE EVIDENCE | C3-04 and C6-05 suites; not part of C6-07 |
| K09 export | NOT EVALUATED in C6-07 | C6-04 fixture proof only; no full export/build/screenshot fidelity trial |
| K10 accessibility | AUTOMATED PARTIAL; MANUAL PENDING | C5-01 audit `ok: true` automated; manual keyboard/AT and C4-03/C4-05 remain unsigned |
| K11 local onboarding | PENDING HUMAN | C5-01 12-user trial not run |
| K12 CPU/GPU/memory | SEPARATE EVIDENCE | C5-03 measured 500/5k/50k with declared gaps |
| K13 safe agent | SEPARATE EVIDENCE | C3-04/C6-05 negative suites; 0 unauthorized side effects in those tests |
| K14 commercial validation | PENDING HUMAN | 0/5 consenting design partners; no interviews, returns or paid-use-case evidence |

Parent M6-11 and M6-12 remain **pending maintainer signoff**. C6-07 is partial and C6-08 is a pending decision brief, so no parent task is claimed done.

## 3. Conditions required before a GO decision

1. **C6-07 human and comparator completion:** freeze visual fixture assets, produce full candidate artifacts for 24 briefs x 3, run at least 2 matched comparator lanes under the predeclared protocol, and complete 3 blinded raters with recorded consent and inter-rater agreement.
2. **Honest paired analysis:** report bootstrap confidence intervals clustered by brief. If intervals cross no effect or results are heterogeneous, mark inconclusive. No retuning on holdout.
3. **K01–K13 applicable gates pass:** no hard failures; mandatory gates (critical states, accessibility, build, data safety) cannot be averaged away. Existing open items (manual keyboard/AT, C4-03/C4-05 signatures, 12-user trial, C5-03 gaps, M3-04/05 open items T-03/T-12, C6-05 ADR) must be closed.
4. **K14 kept separate:** 5 consenting partners, 4 weekly trials, >=3 returning and >=3 concrete paid use cases; pricing only as hypothesis. K14 does not substitute for product-quality evidence.
5. **Maintainer decision:** explicit written approval for the release label, tag, notes and any public comparison claim. Without it this stays NO-GO.

If trials fail relative targets: narrow or refine scope and repeat the trial. Do not market superiority and do not change labels to hide a missed target.

## 4. Maintainer decision (to be completed by the maintainer only)

- Maintainer name: ____________________
- Date: __________
- Decision: [ ] GO (conditions above met)  [ ] NO-GO  [ ] DEFER
- Approved label/tag (if any): ____________________
- Approved public claims: see `claims-register.json`; list claim IDs approved: ____________________
- Notes / conditions:

No approval is implied by this document. See [`claims-register.json`](claims-register.json) and [`README.md`](README.md).
