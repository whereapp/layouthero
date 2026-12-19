# AI03 Evidence — Budżet kontekstu (context budget)

- **Card:** AI03 · M3-04 · P1 · Alfa · **Wymaga:** AI02
- **Base SHA:** `65236f3`
- **Scope implemented:** `fitContextToBudget` reserves response tokens first (`available = max_tokens - reserve_output_tokens`), always keeps mandatory requirement fragments, includes optional fragments when they fit, summarizes optional fragments only from `summary_allowed_fields`, reports omissions and summarized fragments, and returns a token balance. When even the mandatory minimum (or response reserve) does not fit, the call is stopped (`CONTEXT_MINIMUM_EXCEEDS_BUDGET`) and `sendWithinBudget` never invokes the send callback.
- **Files:**
  - `packages/task-composer/src/context-budget.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai03.test.ts`

## Test inputs (synthetic)

- Document `doc-1` with one text node; preview built through `buildContextPreview` (AI02) plus one external long note (`id: "external:big-note"`, `source: "file"`, text `"Note: " + "lorem ipsum dolor sit amet " × 20`).
- Mandatory requirements: `req-cta` (12 tokens) and `req-brand` (8 tokens) → **20 mandatory tokens**.
- Response reserve: **100 tokens**.
- No network calls.

## Odbiór — expected vs actual

**Expected:** exceed the limit by one fragment; show omissions and keep mandatory requirements.

**Actual (`AI03 — exceed limit by one fragment`):**
- `available = 20 + sum(other preview item tokens)` (exactly room for everything except the big note), `max_tokens = available + 100`, `summary_allowed_fields: []`.
- Result `ok: true`; `omitted` has exactly 1 entry: `{ id: "external:big-note", reason: "over_budget", tokens: <full item tokens> }`; `included_item_ids` contains every other item and excludes `external:big-note`.
- Mandatory requirement fragments: `requirement:req-cta` included 12 tokens, `requirement:req-brand` included 8 tokens, both `mandatory: true`, `state: "included"`.
- Balance: `max_tokens = available + 100`, `reserve_output_tokens: 100`, `available_input_tokens: available`, `mandatory_tokens: 20`, `used_input_tokens: available`, `remaining_input_tokens: 0`, `total_used_including_reserve: max_tokens`, `omitted: 1`, `summarized: 0`; `included + summarized + omitted === fragments_total`; `available < 20 + otherTokens + bigNote.tokens`.
- `sendWithinBudget` sends when the budget is ok (send callback called once).

**Summarize-only-allowed-fields (`AI03 — summarize only allowed fields`):**
- Budget: `available = 20 + otherTokens + 40` (room enough for a compact summary, not for the full text).
- Result `ok: true`; `omitted: 0`; `summarized: 1` (`external:big-note`) with `summary_tokens < full item tokens`, `tokens_saved = full - summary`, `allowed_fields: ["id", "kind", "label", "field"]`.
- Summary JSON keys are exactly `["id", "kind", "label"]` (subset of allowed fields), does not contain `"lorem"`, `id === "external:big-note"`. Fragment state `summarized`; `balance.summarized_tokens_saved` equals computed savings; `total_used_including_reserve <= max_tokens`.

## Próba negatywna — expected vs actual

**Expected:** when the minimum does not fit, the call is stopped.

**Actual (`AI03 — minimum does not fit stops the call`):**
- `max_tokens: 50`, `reserve_output_tokens: 35` → `available = 15 < mandatory 20` → `ok: false`, `error.code: CONTEXT_MINIMUM_EXCEEDS_BUDGET`, `mandatory_tokens: 20`, `available_input_tokens: 15`; `sendWithinBudget` returns `sent: false` and the send callback spy is **not called**.
- `max_tokens: 30`, `reserve_output_tokens: 50` → `available = -20` → same error code; `sendWithinBudget` returns `sent: false`; send callback **not called**.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/task-composer test
 ✓ src/ai03.test.ts (4 tests)
 ✓ src/ai02.test.ts (5 tests)
 ✓ src/task-composer.test.ts (20 tests)
 ✓ src/ai08.test.ts (3 tests)
 ✓ src/job.test.ts (14 tests)
 Test Files  5 passed (5)
      Tests  46 passed (46)
```

`packages/task-composer/src/ai03.test.ts`: 4 tests passed.

## Limitations and open gates

- Token counts are deterministic character-based estimates (`ceil(chars/4)`) from the preview or explicit requirement tokens, not real model tokenizer counts.
- Summarization is a deterministic projection onto allowed fields; no model-based summarization is performed.
- Context selection/apply UI for showing omissions is not implemented (model-level report only); UI display remains OPEN.
