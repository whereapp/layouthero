# C3-02 Evidence — Scoped Task Composer

**Backlog Item:** `C3-02` — Scoped task composer (stage M3 / backlog C).
**Parent task:** `M3-04` (AI task runner and context composer — complete).
**Depends on:** `C3-01` (Provider parity and broker — complete), `M3-04` (complete), `M1-03` (atomic commands/revision history — complete).
**Status:** Complete (within feasible scope — see limitations).

## 1. Package Overview

Extended `@layouthero/task-composer` (`packages/task-composer/`, registered in `pnpm-workspace.yaml`) with `ScopedTaskComposer` — a bounded-context job layer on top of `ContextComposer`, `TaskRunner`, and `RunHistory`. Creates job manifests with explicit selected frames/tokens/assets, revision reference, model/budget, preview size estimate; runs jobs through an executor with cancel support; enforces bounded context before execution; never mutates the document.

## 2. Files

| File | Purpose |
|------|---------|
| `src/job.ts` | `ScopedTaskComposer` — `createJob`/`getJob`/`listJobs`/`setJobStatus`/`runJob`/`cancelJob`/`verifyBoundedContext`/`getHistory`/`clear`/`size`; `JobStatus` union, `JobManifest`, `JobResult`, `ScopedTaskComposerOptions` types |
| `src/job.test.ts` | 14 tests: compose-integrated stale/budget/forbidden rejection, createJob/getJob/listJobs/idempotency, bounded context enforcement, runJob returns JobResult with status "done", review status transition, cancelJob with AbortSignal abort, verifyBoundedContext exact ID snapshot, no document API mutation |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **Bounded context:** `createJob` routes through `ContextComposer.compose()` which rejects stale revisions, oversized context, and secret-like data before the job is ever admitted.
- **Job lifecycle:** `draft → queued → running → review/done → failed/cancelled/denied`; only `draft`/`failed` jobs are runnable; runnable statuses guarded by `JOB_NOT_FOUND`/`JOB_NOT_DRAFT` errors (no throwing).
- **No mutation:** `runJob` passes a read-only `TaskContext` (bounded IDs only) to the executor; the returned `TaskResult`/`proposalId` is handed to the caller to apply through the normal proposal/apply flow (M3-05).
- **Cancel/retry:** `cancelJob(runId)` forwards to `TaskRunner.cancel()` which aborts via `AbortSignal`; `runJob` catches cancellation and returns `JOB_CANCELLED` without throwing.
- **Verify bounded context:** `verifyBoundedContext(id)` returns the exact frame/token/asset ID arrays that would be sent to the model — auditable scope surface.
- **Run history:** each run recorded via `RunHistory.record(run, budget)`; retrievable via `getHistory()`.
- **No secrets logged:** secret-like data rejected at compose time; auth/secret handling delegated to `@layouthero/provider` + `@layouthero/secrets`.

## 4. Verification

```
pnpm --filter @layouthero/task-composer lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/task-composer test   — vitest: 34 passed (2 files: task-composer 20 + job 14)
pnpm run typecheck                              — 0 errors across all workspaces (core, provider, secrets, task-composer, renderer, web)
```

## 5. Acceptance Criteria

- [x] Brief constraints, explicit selected frames and token IDs (bounded scope)
- [x] Model/budget, revision referenced (stale-revision rejection)
- [x] Preview readable scope (`previewSizeEstimate`, no broad implicit scope)
- [x] Cancel/retry with AbortSignal-based cancel, no throwing on cancel
- [x] No document mutation during generation (TaskResult handed to caller)
- [x] Event/run history records result
- [x] `verifyBoundedContext` auditable ID snapshot
- [x] 34 unit tests passing, typecheck clean

## 6. Limitations (requires user decision)

Cancellation and retry behavior are verified against `MockProvider`/in-memory `TaskRunner`. Real remote endpoints, real secrets, and actual model call latency/timeout/retry were not exercised — per AGENTS.md no real endpoints or secrets were configured. To complete this slice fully against live behavior, supply real endpoint URLs/auth tokens and re-run against them.

## Next

With M3-01/M3-02/M3-03/M3-04/C3-01/C3-02 complete, the dependency-ready elements are **C2-01 (wrap/grid)**, **durable resources**, **archive**, and the **M2 gate** (per backlog order).
