# AI18 Evidence — Porównanie modeli (model comparison)

- **Card:** AI18 · M6-11 · P1 · Beta · **Wymaga:** AI04
- **Base SHA:** `9e605d9` (AI17 committed on top of `55065c7`)
- **Scope implemented:** `freezeComparisonPlan` in `@layouthero/provider` freezes input parameters (`prompt`, `context_fingerprint`, `input_tokens`, `output_limit_tokens`, `temperature`, `tools`), limits (`max_duration_ms`, `max_attempts_per_model`, `max_cost_per_attempt`), model specs with versions, attempts per model and the AI04 price table into a deep-cloned plan bound by a SHA-256 `frozen_digest`. `compareModels` verifies the digest, rejects attempts with a different model/provider/version or beyond the frozen attempt count, reuses AI04 `computeTaskCost` for every recorded attempt, and reports time, cost and correction minutes for accepted results plus raw K02–K06 data. Rejections (`rejected`), `limit_exceeded`, `unfinished` records and unrun planned attempts (`missing_attempts` counted as unfinished) stay in the K02 denominator.
- **Files:**
  - `packages/provider/src/modelComparison.ts`
  - `packages/provider/src/index.ts`
  - `packages/provider/src/ai18.test.ts`

## Test inputs (synthetic, no network, no real provider or price)

- Plan `plan-ai18`, task `brief-landing-page`, `frozen_at: "2026-12-19T10:00:00.000Z"`, prompt `"Przygotuj układ strony docelowej"`, `context_fingerprint: "ctx-sha256:demo-ai18"`, `input_tokens: 1200`, `output_limit_tokens: 800`, `temperature: 0.2`, `tools: ["read","propose"]`.
- Limits: `{ max_duration_ms: 30000, max_attempts_per_model: 2, max_cost_per_attempt: 100 }`; models `p1/model-a@2026-12-01` (`model_id: "model-a"`), `p2/model-b@2026-12-10` (`model_id: "model-b"`); `attempts_per_model: 2`.
- AI04 configured price table `configured-table-ai18` (`currency: "CONFIG-UNITS"`, `effective_date: "2026-12-19"`, `rate_source: "configuration"`, `is_real_world_price: false`): `p1/model-a` input 2 / cached 0.5 / output 8 / tool 0.25 per million/tool; `p2/model-b` input 4 / cached 1 / output 16 / tool 0.5.
- Acceptance attempts (4): `a1` accepted duration 1200 ms, correction 2 min, usage 1M input / 500k output / 2 tools, quality 4.5; `a2` accepted 1800 ms, 4 min, 500k input / 200k cached / 250k output / 1 tool, quality 4.0; `b1` accepted 900 ms, 1 min, 1M input / 250k output / 1 tool, quality 4.2; `b2` accepted 700 ms, 2 min, 500k input / 200k cached / 125k output / 1 tool, quality 3.8.
- Negative attempts (6 recorded for 8 planned across 2 models): model-a `a1` accepted 1000 ms/2 min/1M input/quality 4; `a2` rejected 500 ms/500k input (`HUMAN_REJECTED`); `a3` limit_exceeded 2000 ms/empty usage (`MAX_COST_EXCEEDED`); `a4` unfinished 4000 ms/250k input (`TIMEOUT`). model-b `b1` accepted 800 ms/1 min/1M input; `b2` rejected 600 ms/500k input (`HUMAN_REJECTED`); 2 planned model-b attempts were not recorded. Unit price table: input/output/tool 1 per million/1.

## Odbiór — expected vs actual

**Expected:** freeze input parameters, limits, versions and attempt count before start; compare time, cost and correction minutes for the accepted result.

**Actual (`AI18 — freezes parameters before start and compares time, cost and correction minutes for accepted results`):**
- Freeze: `ok: true`, `schema: "layouthero.model-comparison-plan.v1"`, `frozen_digest` matches `^[0-9a-f]{64}$`; frozen input, limits, model versions and `attempts_per_model: 2` equal the configured values. Mutating the original input after freeze (prompt, `max_duration_ms`, model version, price rate) left the frozen plan unchanged.
- Report: `schema: "layouthero.model-comparison.v1"`, `plan_id: "plan-ai18"`, `frozen_digest` equals plan digest, `raw_attempts` length 4.
- `model-a`: `planned/recorded/missing: 2/2/0`, `denominator: 2`, `status_counts: { accepted: 2, rejected: 0, limit_exceeded: 0, unfinished: 0 }`, `accepted_count: 2`, `acceptance_rate: 1`, `k02_accepted_trials: { accepted_trials: 2, denominator: 2, acceptance_rate: 1, acceptance_pct: 100 }`; `total_duration_ms: 3000`, `average_accepted_duration_ms: 1500`, `median_accepted_duration_ms: 1500`, `average_accepted_correction_minutes: 3`, `median_accepted_correction_minutes: 3`, `total_correction_minutes: 6`; `cost: { total_cost: 9.85, accepted_cost: 9.85, cost_per_accepted: 4.925, currency: "CONFIG-UNITS" }`; `k04_quality: { scores: [4.5, 4.0], mean: 4.25 }`; `k05_repair_burden: { accepted_attempts_with_repair: 2, total_correction_minutes: 6, mean_correction_minutes: 3, median_correction_minutes: 3 }`; `k06_context_spend: { price_table_id: "configured-table-ai18", effective_date: "2026-12-19", total_cost: 9.85, accepted_cost: 9.85, cost_per_accepted: 4.925, unknown_rates: 0, complete: true }`; accepted duration values `[1200,1800]`, correction values `[2,4]`.
- `model-b`: `average/median_accepted_duration_ms: 800`, `average/median_correction_minutes: 1.5`, `cost.total_cost: 13.2`, `cost.cost_per_accepted: 6.6`, `k04_quality.mean: 4`, `acceptance_rate: 1`.
- Comparison table `by_model` has both rows; `lowest: { mean_accepted_duration_ms: "model-b", cost_per_accepted: "model-a", mean_accepted_correction_minutes: "model-b" }`; notes state the plan was frozen before start.

## Próba negatywna — expected vs actual

**Expected:** include rejections, limits and unfinished tasks in the denominator.

**Actual (`AI18 — includes rejections, limit hits, unfinished tasks and unrun attempts in the denominator`):**
- `model-a`: `planned_attempts: 4`, `recorded_attempts: 4`, `missing_attempts: 0`, `denominator: 4`, `accepted_count: 1`, `acceptance_rate: 0.25` (not 1), `status_counts: { accepted: 1, rejected: 1, limit_exceeded: 1, unfinished: 1 }`, `k02_accepted_trials: { accepted_trials: 1, denominator: 4, acceptance_rate: 0.25, acceptance_pct: 25 }`, `k03_time_to_accepted: { mean_accepted_ms: 1000, median_accepted_ms: 1000, non_accepted_attempts: 3, censored_attempts: 1 }`; `average_accepted_duration_ms: 1000`, `average_accepted_correction_minutes: 2`; `cost: { total_cost: 1.75, accepted_cost: 1, cost_per_accepted: 1.75 }` (cost per accepted includes failed/limit/unfinished spend); `k06_context_spend.total_cost: 1.75`, `cost_per_accepted: 1.75`.
- `model-b`: `planned_attempts: 4`, `recorded_attempts: 2`, `missing_attempts: 2` (unrun attempts counted as unfinished), `denominator: 4`, `accepted_count: 1`, `acceptance_rate: 0.25`, `status_counts: { accepted: 1, rejected: 1, limit_exceeded: 0, unfinished: 2 }`, `k03.non_accepted_attempts: 3`, `k03.censored_attempts: 2`; `total_duration_ms: 1400`, `cost: { total_cost: 1.5, cost_per_accepted: 1.5 }`.
- `raw_attempts` length 6; `comparison.by_model` rows `[["model-a",1,4],["model-b",1,4]]`; report notes contain `"Rejected, limit_exceeded, unfinished and unrun planned attempts"`.

Additional guard (`AI18 — rejects changed frozen plans, mismatched model versions and attempts beyond the frozen count`):
- Tampered `input.temperature` after freeze → `ok: false`, `code: "PLAN_DIGEST_MISMATCH"`.
- Attempt with version `2026-12-02` vs frozen `2026-12-01` → `ATTEMPT_PLAN_MISMATCH`.
- Two attempts for `attempts_per_model: 1` → `ATTEMPT_COUNT_EXCEEDED`.

## Commands run and real output

```
$ pnpm --filter @layouthero/provider lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/provider test -- src/ai18.test.ts
 ✓ src/ai18.test.ts (3 tests) 40ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

## Limitations and open gates

- All runs, durations, correction minutes, quality scores and prices are synthetic test fixtures; no real model provider, network call, human user or real-world price table was used. Results are not a general speed/cost/quality claim.
- `compareModels` analyses caller-supplied attempt records; executing live attempts against providers, measuring wall time/correction minutes in a UI and collecting blind quality scores are not implemented here (OPEN).
- Cost uses the AI04 configured price table and reports unknown rates as `null`; provider-locked unknown rates are never treated as zero. Real billing/provider cost reconciliation remains OPEN.
- Unrun planned attempts count as unfinished in the denominator without a duration/cost observation; how to attribute wall time or spend to them is not modelled beyond counting them (OPEN).
- No paired statistical analysis (bootstrap CI by brief, cluster repeated seeds) or UI/report view for model comparison is implemented; raw K02–K06 values are exposed for downstream evaluation (OPEN). Maintainer sign-off for M6-11 remains OPEN.
