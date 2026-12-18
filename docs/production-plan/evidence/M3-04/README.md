# M3-04 Evidence — AI Task Runner and Context Composer

**Backlog Item:** `M3-04` — AI task runner and context composer.
**Stage:** M3.
**Depends:** `M3-01` (provider interface/mock), `M1-03` (atomic commands/revision history).
**Status:** Complete.

## 1. Package Overview

New workspace package `@layouthero/task-composer` at `packages/task-composer/`, registered in `pnpm-workspace.yaml`. Provides scoped AI task composition and execution: context selection, budget tracking, task running with streaming/cancel/retry, and run history. **No document mutation** — the runner produces a TaskResult (e.g. proposal id) without touching the document.

## 2. Files

| File | Purpose |
|------|---------|
| `package.json` | Package manifest (`@layouthero/task-composer@0.1.0`, vitest test script, `tsc --noEmit` lint) |
| `tsconfig.json` | Strict TypeScript config with DOM lib (`crypto`, `btoa`/`atob`) |
| `src/types.ts` | `TaskStatus`, `TaskEventType`, `TaskEvent`, `TaskError`, `TaskBudget`, `TaskContext`, `TaskResult`, `TaskRun`, `TaskConfig`, `TaskExecutor`, `ComposerOptions`, `HistoryEntry`; `createTaskId`, `createRunId`, `nowIso` |
| `src/composer.ts` | `ContextComposer` — select readable nodes/tokens/assets, estimate context size, enforce budget, reject stale revisions, reject forbidden (secret-like) data, compose `TaskContext` |
| `src/runner.ts` | `TaskRunner` — execute `TaskConfig` via `TaskExecutor`, streaming `TaskEvent`s, `cancel(runId)`, `retry(runId, config)`, `getRun`, `listRuns`, `listRunsForTask`; no document mutation |
| `src/history.ts` | `RunHistory` — record runs with budgets, `getHistory`, `filterByStatus`, `filterByModel`, `getExceededBudget`, `getCostsByModel`; estimates not presented as invoices |
| `src/index.ts` | Public barrel exports |
| `src/task-composer.test.ts` | 20 tests: ids/timestamps, composer (compose, stale, too large, forbidden, excluded data), runner (done, cancel, retry, non-retryable fail, retry exhaustion, getRun/listRuns), history (record, filter, costs, exceeded budget, clear) |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **No mutation:** `TaskRunner` never mutates the document; the executor returns a `TaskResult` (e.g. proposal id) that the caller applies through the normal proposal/apply flow (M3-05).
- **Scoped context:** `ContextComposer.compose()` requires explicit selected frame/token/asset IDs, brief, revision; rejects stale revisions, oversized context, and secret-like data.
- **Budget:** `TaskBudget` with model, max estimated tokens/cost, actual tokens/cost; `RunHistory.getExceededBudget()` flags over-budget runs; estimates are not presented as invoices.
- **Cancel/retry:** `TaskRunner` supports `AbortSignal`-based cancel, retry with exponential backoff on retryable errors (timeout/network), configurable max retries.
- **No secrets logged:** secret-like patterns (`sk-`, `ghp_`, `AIza`, `Bearer`) detected in context and rejected before composition.

## 4. Verification

```
pnpm --filter @layouthero/task-composer lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/task-composer test   — vitest: 20 passed (1 file)
pnpm run typecheck                              — 0 errors across all workspaces (core, provider, secrets, task-composer, renderer, web)
```

## 5. Acceptance Criteria

- [x] Brief constraints, explicit selected frames and token IDs
- [x] Model/budget, revision referenced
- [x] Preview readable scope (previewSizeEstimate)
- [x] Cancel/retry with no broad implicit scope
- [x] No document mutation during generation
- [x] Event log records result
- [x] 20 unit tests passing, typecheck clean

## Next

With M3-04 complete, **C3-02 (Scoped task composer)** is dependency-ready (depends on C3-01 which is complete, parent M3-04 now complete).
