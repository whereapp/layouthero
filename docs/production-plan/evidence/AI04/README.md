# AI04 Evidence — Koszt zadania (task cost)

- **Card:** AI04 · M3-04 · P0 · Alfa · **Wymaga:** AI03
- **Base SHA:** `65236f3`
- **Scope implemented:** configurable, explicitly labeled price table (`rate_source: "configuration"`, `is_real_world_price: false`, dated `effective_date`); `computeTaskCost` separates input, cached input, output and tool costs per response and per retry/failed attempt, reports retries, and marks unknown models/rates as `unknown` with `amount: null` (never zero).
- **Files:**
  - `packages/provider/src/pricing.ts`
  - `packages/provider/src/index.ts`
  - `packages/provider/src/ai04.test.ts`

## Test inputs (synthetic configuration, NOT real prices)

Configured table `configured-table-2026-12-19`, `effective_date: 2026-12-19`, currency label `CONFIG-UNITS`:
- provider `local-1`, model `model-a`: `input_per_million: 2`, `cached_input_per_million: 0.5`, `output_per_million: 8`, `tool_call: 0.25`.
- Responses (two successful, one failed attempt):
  1. `resp-1` attempt 1 ok: input 1,000,000; cached 400,000; output 500,000; tools 2.
  2. `resp-failed` attempt 2 failed (`REQUEST_TIMEOUT`): input 500,000.
  3. `resp-2` attempt 3 ok: input 250,000; cached 100,000; output 100,000; tools 1.

## Odbiór — expected vs actual (K06 report)

**Expected:** bill for two responses and one failed attempt separated by kind, compared with a dated configured price table.

**Actual (`AI04 — bill for two responses and one failed attempt`):**

| Response | Kind | Input | Cached input | Output | Tools | Subtotal |
|---|---|---|---|---|---|---|
| resp-1 (attempt 1) | response | 2 | 0.2 | 4 | 0.5 | 6.7 |
| resp-failed (attempt 2) | failed_attempt | 1 | — | — | — | 1 |
| resp-2 (attempt 3) | response | 0.5 | 0.05 | 0.8 | 0.25 | 1.6 |

- Retries: `{ attempts: 3, failed_attempts: 1, retried_attempts: 1, failed_cost: 1 }`.
- Totals: `input: 3.5`, `cached_input: 0.25`, `output: 4.8`, `tools: 0.75`, `failed_attempts_cost: 1`, `total ≈ 9.3`, `complete: true`, `unknown_rates: []`.
- Report `price_table` label: `{ id: "configured-table-2026-12-19", effective_date: "2026-12-19", currency: "CONFIG-UNITS", rate_source: "configuration", is_real_world_price: false }`; notes state the rates are configuration, not verified real-world prices.

## Próba negatywna — expected vs actual

**Expected:** an unknown rate is marked explicitly and never treated as zero.

**Actual (`AI04 — unknown rate is explicit and never zero`):**
- Model configured with only input/output rates; request reports cached input 1,000 and 1 tool call → cached and tool lines have `rate: "unknown"`, `amount: null`, `status: "unknown_rate"`; response subtotal `null`; `totals.cached_input: null`, `totals.tools: null`, `totals.total: null`; `complete: false`; `unknown_rates` reasons `cached_input_rate_not_configured` and `tool_rate_not_configured`. Assertions confirm `amount` is `null` and `not.toBe(0)`.
- Model not present in the price table → all lines `unknown_rate`, `unknown_rates` reasons `model_not_in_price_table`, `totals.total: null`, `complete: false`.
- Validation: invalid `effective_date` throws `YYYY-MM-DD` error; negative rate throws non-negative error.

## Commands run and real output

```
$ pnpm --filter @layouthero/provider lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/provider test
 ✓ src/ai01.test.ts (8 tests)
 ✓ src/ai04.test.ts (4 tests)
 ✓ src/connection.test.ts (10 tests)
 ✓ src/broker.test.ts (27 tests)
 ✓ src/registry.test.ts (10 tests)
 ✓ src/provider.test.ts (30 tests)
 ✓ src/cost.test.ts (13 tests)
 ✓ src/adapter.test.ts (8 tests)
 Test Files  8 passed (8)
      Tests  110 passed (110)
```

`packages/provider/src/ai04.test.ts`: 4 tests passed.

## Limitations and open gates

- Prices are **configuration only** (`CONFIG-UNITS`); no real provider price list, currency conversion, billing or invoices exist. Existing `JobCostMeter` (`billing: "none"`) remains unchanged and separate.
- K06 is measured only for synthetic local usage; real provider-locked unknown pricing and accepted-attempt efficiency comparisons are OPEN.
- Cost report is not yet wired into `TaskRunner`/`RunHistory`; AI05 consumes it for the run journal.
