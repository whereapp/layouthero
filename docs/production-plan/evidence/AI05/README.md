# AI05 Evidence — Wznowienie przebiegu (run resume)

- **Card:** AI05 · M3-04 · P0 · Alfa · **Wymaga:** AI04
- **Base SHA:** `65236f3`
- **Scope implemented:** `RunJournal` saves `run_id`, `last_confirmed_stage`, `issued_budget`, price table, usage responses and an ordered event log; `exportRun`/`RunJournal.fromJSON` persist and reload a run; `resume` validates a saved response without a second provider request or new usage charge; without a saved response, an unknown provider state requires `checkProviderState` before any retry.
- **Files:**
  - `packages/task-composer/src/run-resume.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai05.test.ts`

## Test inputs (synthetic)

- Configured price table `configured-ai05`, `effective_date: 2026-12-19`, currency label `CONFIG-UNITS`: provider `local-1`, model `model-a`, rates input 2 / cached 0.5 / output 8 / tool 0.25 per configured unit.
- Issued budget: `{ max_tokens: 2000, reserve_output_tokens: 500, max_cost: 1, currency: "CONFIG-UNITS" }`.
- Run `run-ai05-1`: request sent, response `resp-1` received with usage `{ input_tokens: 1_000_000, cached_input_tokens: 200_000, output_tokens: 250_000, tool_calls: 1 }`, then interrupted before validation (`crash_after_response_before_validation`).
- No network calls.

## Odbiór — expected vs actual

**Expected:** interrupt after receiving the response before validation; resume without local re-charging.

**Actual (`AI05 — interrupt after response before validation and resume`):**
- Journal record after response: `stage: "response_received"`, `last_confirmed_stage: "requested"`, `usage.length: 1`.
- Serialized record contains `run_id: "run-ai05-1"`, `last_confirmed_stage: "requested"`, `issued_budget` equal to input, `stage: "response_received"`.
- Reloaded journal (`RunJournal.fromJSON`) `resume` with `validate` and `retry` spies:
  - `ok: true`, `reused_response: true`, `charged_again: false`, `retry_started: false`, final `stage: "proposal_created"`, `last_confirmed_stage: "proposal_created"`, `validation: { ok: true, proposal_id: "prop-ai05" }`.
  - `validate` called exactly once with saved response `resp-1` content; `retry` callback **not called**.
  - `usage` stays length 1; cost report totals identical before/after resume: `input: 2`, `cached_input: 0.1`, `output: 2`, `tools: 0.25`, `total ≈ 4.35`.
- Event log (dziennik zdarzeń), ordered `seq` 1..9:
  `run_created`, `budget_issued`, `request_sent`, `response_received`, `interrupted`, `resumed`, `validation_started`, `validated`, `proposal_created`.

## Próba negatywna — expected vs actual

**Expected:** unknown state at the provider requires a check before retry.

**Actual (`AI05 — unknown provider state requires a check before retry`):**
- Run `run-ai05-2`: `markRequested` then interrupted before any response.
- `resume` without `checkProviderState` → `ok: false`, `code: PROVIDER_STATE_UNKNOWN`; retry spy **not called**.
- `checkProviderState: async () => "unknown"` → `ok: false`, `code: PROVIDER_STATE_UNKNOWN`; retry not called.
- `checkProviderState: () => "completed"` → `ok: false`, `code: PROVIDER_STATE_COMPLETED`; retry not called (no automatic retry).
- `checkProviderState: async () => "not_received"` with retry callback → `ok: true`, `retry_started: true`, `reused_response: false`, `charged_again: false`, `stage: "requested"`; retry called once; usage stays length 0.
- Event log contains `provider_state_unknown`, `provider_state_checked`, `retry_started`.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/task-composer test
 ✓ src/ai02.test.ts (5 tests)
 ✓ src/job.test.ts (14 tests)
 ✓ src/ai08.test.ts (3 tests)
 ✓ src/task-composer.test.ts (20 tests)
 ✓ src/ai03.test.ts (4 tests)
 ✓ src/ai05.test.ts (2 tests)
 Test Files  6 passed (6)
      Tests  48 passed (48)
```

`packages/task-composer/src/ai05.test.ts`: 2 tests passed.

## Limitations and open gates

- Journal persistence is JSON export/import; durable storage (disk/IndexedDB) and crash recovery wiring remain OPEN.
- Provider state check, retry and validation are caller-supplied callbacks; no live provider job-status endpoint is implemented.
- Validation failure keeps the saved response path (`validation_failed` event) but does not include a retry policy; real provider reconciliation is OPEN.
