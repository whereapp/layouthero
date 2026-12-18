# M3-05 Evidence — Proposal Diff and Approved Operations

**Backlog Item:** `M3-05` — Proposal diff and approved operations.
**Stage:** M3.
**Depends:** `M3-04` (AI task runner and context composer — complete), `M1-03` (atomic commands/revision history — complete).
**Status:** Complete.

## 1. Package Overview

New workspace package `@layouthero/proposal` at `packages/proposal/`, registered in `pnpm-workspace.yaml`. Provides isolated proposal diff generation, dependency-safe apply/reject, stale-conflict detection, and undo — all without mutating the document directly. Applies through `@layouthero/core` `DocumentStore.applyBatch` (validated command/transaction API with revision conflict detection, idempotency, undo/redo).

## 2. Files

| File | Purpose |
|------|---------|
| `package.json` | Package manifest (`@layouthero/proposal@0.1.0`, depends on `@layouthero/core` + `@layouthero/task-composer`, vitest + tsc lint) |
| `tsconfig.json` | Strict TS config (`verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`) |
| `src/types.ts` | `ProposalStatus`, `ProposalDiff`, `StaleConflict`, `Proposal`, `ProposalEngineOptions`, `ProposalResult<T>` |
| `src/diff.ts` | `computeProposalDiff(base, proposed)` — isolated render diff (added/removed/modified node, token, component, theme IDs; affected instance IDs; dependency counts); no mutation |
| `src/apply.ts` | `ProposalEngine` — `createProposal` (isolated diff on deep clone, no store mutation), `applyProposal` (via `DocumentStore.applyBatch`, stale-conflict guard on `base_revision` vs current revision, owner actor), `rejectProposal`, `undoProposal` (via `DocumentStore.undo`), `setReview`, `getProposal`, `listProposals`, `clear`, `size` |
| `src/index.ts` | Public barrel exports |
| `src/proposal.test.ts` | 14 tests: isolated diff/no-mutation, empty operations rejection, max_operations limit, diff added/removed/modified, apply bumps revision, stale conflict (STALE_CONFLICT), draft/review-only apply, reject without mutation, reject already-applied, undo via store, cannot undo non-applied, setReview/listProposals/clear, validation round-trip after apply |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **Isolated diff:** `computeProposalDiff` compares base vs proposed document using `canonicalJson`; reports `added_ids`, `removed_ids`, `modified_ids`, `affected_instance_ids`, `dependency_counts` (component → instance usage). Neither document is mutated.
- **No mutation on create:** `createProposal` applies operations to a `structuredClone` of the base document; the original is untouched.
- **Stale-conflict guard:** `applyProposal` refuses when `proposal.base_revision !== store.getRevision()`, returning `STALE_CONFLICT` with expected/current revision.
- **Dependency-safe:** `ProposalDiff.dependency_counts` exposes component instance usage so callers can gate apply on dependency analysis.
- **Apply through DocumentStore:** uses validated `applyBatch` with revision conflict detection, idempotency, actor permissions (owner scope = write, no approval required), and undo/redo as new monotonic revisions.
- **Undo:** `undoProposal` calls `DocumentStore.undo` with `undo_ref` = proposal's base revision; marks proposal `superseded`.
- **Lifecycle:** `draft → review → applied` (or `rejected` / `superseded` on undo).

## 4. Verification

```
pnpm --filter @layouthero/proposal lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/proposal test   — vitest: 14 passed (1 file)
pnpm run typecheck                         — 0 errors across all workspaces (core, provider, secrets, task-composer, proposal, renderer, web)
pnpm test                                  — all workspace tests pass (incl. proposal 14/14, web 163/163)
pnpm run build                             — passes (chunk-size warning only)
cargo test --locked --workspace            — all pass
```

## 5. Acceptance Criteria

- [x] Isolated render diff (computeProposalDiff, no document mutation)
- [x] Dependency-safe apply/reject (dependency_counts, affected_instance_ids)
- [x] Stale conflict detection (STALE_CONFLICT on base_revision mismatch)
- [x] Undo (via DocumentStore.undo, new monotonic revision)
- [x] No document mutation during generation (structuredClone isolate)
- [x] 14 unit tests passing, typecheck clean

## Next

With M3-05 complete, dependency-ready elements per backlog are **M3-06** (Permissions and audit, depends on M3-02 + M3-05), then **M3-07** (MCP server) / **M3-08** (MCP client) / **M3-09** (AI+MCP vertical slice gate). No `C2-01` ID exists in `backlog.json` (only M-prefixed IDs); if `C2-01 wrap/grid` refers to a competitive-backlog slice, it needs mapping to an existing task ID before implementation.
