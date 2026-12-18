# M3-01 Evidence — @layouthero/provider Package

**Backlog Item:** `M3-01` — Implement `@layouthero/provider` package.
**Depends:** None (new package).
**Status:** Complete

## 1. Package Overview

New workspace package `@layouthero/provider` at `packages/provider/`, registered in `pnpm-workspace.yaml`. Provides provider capability declarations, streaming normalization, cancellation tokens, error handling, and a deterministic mock provider for testing.

## 2. Files

| File | Purpose |
|------|---------|
| `package.json` | Package manifest (`@layouthero/provider@0.1.0`, vitest test script, `tsc --noEmit` lint) |
| `tsconfig.json` | Strict TypeScript config (`verbatimModuleSyntax`, `noEmit`) |
| `src/types.ts` | `ProviderConfig`, `ProviderCapabilities`, `ProviderContext`, `ProviderError`, result types |
| `src/errors.ts` | `ProviderError` class, `normalizeError`, `isProviderError` |
| `src/cancel.ts` | `createCancelToken`, `throwIfCancelled` |
| `src/stream.ts` | `StreamEvent<T>`, `StreamHandler<T>`, `createStreamEvent`, `startStreamEvent`, `chunkStreamEvent`, `toolCallStreamEvent`, `toolResultStreamEvent`, `progressStreamEvent`, `errorStreamEvent`, `doneStreamEvent`, `cancelledStreamEvent`, `normalizeStream`, `collectStream` |
| `src/mock.ts` | `MockProvider` class, `createMockProvider`, `createDefaultMockConfig` |
| `src/index.ts` | Public barrel exports |
| `src/provider.test.ts` | 30 tests covering capabilities, read/propose/apply/render, streaming, cancel, error normalization |

## 3. Key Design

- **Strict typing:** `verbatimModuleSyntax` — all imports use `import type` for type-only bindings.
- **Streaming:** `normalizeStream` wraps an `AsyncIterableIterator<T>` into normalized `StreamEvent<T>` events (start/chunk/done/cancelled) with optional `onEvent` handler and cancellation signal. `collectStream` materializes events into an array.
- **Cancellation:** `createCancelToken` returns `{ cancelled: boolean, cancel() }`; `throwIfCancelled` throws when cancelled.
- **Mock provider:** Deterministic, seedable, returns fixed capabilities with streaming + cancel enabled, tools: read/propose/apply/render/cancel/capabilities; output formats: png/svg/json.

## 4. Verification

```
pnpm --filter @layouthero/provider lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/provider test   — vitest: 30 passed (1 file)
pnpm run typecheck                        — 0 errors across all workspaces (core, provider, secrets, renderer, web)
pnpm test                                 — core 104, renderer 21, web 163, provider 30, secrets 23 — all pass
pnpm run build                            — web build OK
```

## Acceptance Criteria

- [x] `@layouthero/provider` package created and registered in `pnpm-workspace.yaml`
- [x] Provider types (config, capabilities, context, error) defined
- [x] Streaming normalization (`StreamEvent<T>`, `normalizeStream`, `collectStream`)
- [x] Cancellation token support
- [x] Deterministic mock provider for testing
- [x] 30 unit tests passing
- [x] Typecheck clean across workspace
