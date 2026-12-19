# C6-07 — Blind competitive benchmark and partner trial

Status: **PARTIAL AUTOMATED EVIDENCE — PENDING HUMAN AND COMPARATOR GATES. No comparative claim.**

Only the candidate objective preflight was run: all 24 frozen corpus briefs x 3 repeats = 72 real trials of brief graph validation, state/action coverage and prototype diagnostics. No full design/export artifacts, no blinded human ratings, no competitor lanes and no partner interviews exist. Missing values are `null`, not zero. No superiority, speed or quality claim is made.

## Files

- [`corpus-freeze.json`](corpus-freeze.json) — frozen manifest of 24 tasks (6 pilot, 18 holdout), per-task SHA-256, oracle counts, widths, proposed caps and analysis parameters.
- [`raw-trials.json`](raw-trials.json) — 72 recorded candidate preflight trials (24 tasks x 3 seeds) with real measured objective results; human/competitor fields explicitly `null` and pending.
- [`ratings.json`](ratings.json) — blinded rating rubric template with 3 rater slots, anchors and hard gates; **0 ratings recorded**, every rater pending, agreement `null`.
- [`paired-report.json`](paired-report.json) — paired analysis status, objective results, K01–K14 status table, open human gates; verdict `INCONCLUSIVE — NOT EVALUABLE` for competitive claims.
- [`partner-trial.json`](partner-trial.json) — K14 partner trial record; 0/5 partners, status pending, no fabricated consent or quotes.
- [`protocol.md`](protocol.md) — predeclared protocol adapted from `docs/competitive/BENCHMARKS.md`.

## Real results (candidate objective preflight only)

- Corpus: 24 tasks, 6 domains, 6 pilot + 18 holdout, corpus SHA-256 in `corpus-freeze.json`.
- Trials recorded: 72 (pilot 18, holdout 54).
- Brief/oracle match: all 24 tasks valid; pilot briefs match the frozen C6-01 fixtures.
- Coverage on the brief graph: 100% critical pairs and 100% total states/actions for all 24 tasks.
- Prototype graph: all 24 valid; 0 dangling edges.
- Determinism: identical brief hash across all 3 seeds for every task.
- Preflight pass rate: 72/72 (Wilson 95% interval 0.949–1.000, recorded in `paired-report.json`). This interval covers the preflight check only, not human or competitor outcomes.
- Full trials completed: 0. Human ratings: 0/3 raters. Competitor lanes: 0. Partner interviews: 0/5.

## K-metric status in this evidence

- K01: PARTIAL — 100% on brief/prototype graph; rendered artifact coverage not measured.
- K02–K06, K09: NOT EVALUATED — no full artifacts, ratings, times, repair sessions, provider costs or export/build runs.
- K07, K12: separate evidence in C5-03.
- K08, K13: separate evidence in C3-04 and C6-05.
- K10, K11: pending human gates (C5-01/C5-04).
- K14: PENDING — 0/5 consenting design partners.

## Open human and external gates

1. Frozen original shared visual fixture assets (not present in repository today).
2. 3 consenting blinded human raters with training and counterbalanced assignments.
3. Full candidate artifacts and acceptance/build/accessibility/timing records for 24 x 3 trials.
4. Approval, access and budget for at least 2 relevant matched competitor lanes under the same protocol.
5. 5 consenting design partners for 4 weekly trials (K14).
6. Maintainer approval before publishing any comparative result or changing release labels.

## Reproduce

```sh
pnpm --filter @layouthero/quality run test
pnpm --filter @layouthero/quality run lint
```

The evidence JSON files are written by `packages/quality/src/c6-07.test.ts` from the actual test run.

## Limits

- Preflight is specification-level: it builds brief and prototype graphs, not designed screens, source code or renders.
- No human rating, interview, consent or partner traction was fabricated; those gates stay open.
- Comparator products were not installed, licensed, funded or tested; no baseline numbers were invented.
- Visual fixture assets are not in the repository, so `visualFixturesFrozen` is `false` for all tasks.
