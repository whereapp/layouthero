# M4-01 Evidence — Deterministic quality rules

**Backlog Item:** `M4-01` — Deterministic quality rules.
**Stage:** M4.
**Depends:** `M2-06` (starter templates + asset persistence — complete).
**Status:** Complete.

## Package

`@layouthero/quality` at `packages/quality/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`.

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | Rule IDs, severity, issue/report/options types, evidence factory, contrast severity helper |
| `src/rules.ts` | Pure rule checks: layout overflow, contrast, token validity, dimensions; `auditDocument` orchestrator |
| `src/index.ts` | Public API barrel |
| `src/quality.test.ts` | 18 tests covering all rules, evidence, severity, pass/fail |

## Design

- **Pure functions:** never mutate the `Document`; all checks read-only.
- **Deterministic evidence:** each issue carries `revision` + `snapshotHash` (hash of canonical JSON of the document at audit time).
- **Rule IDs:** `OVERFLOW_HORIZONTAL`, `OVERFLOW_VERTICAL`, `OVERFLOW_BOTH`, `FILL_IN_HUG_PARENT`, `INVALID_CONSTRAINT`, `CHILD_MIN_EXCEEDS_CONTAINER`, `PADDING_EXCEEDS_SIZE`, `CONTRAST_LOW`, `TOKEN_ALIAS_CYCLE`, `TOKEN_UNKNOWN_ALIAS`, `WIDTH_INVALID`, `COORDINATE_OUT_OF_BOUNDS`.
- **Severity:** `error` / `warning` / `info`; `passed` is true only when zero `error`-severity issues exist.
- **WCAG AA contrast:** default minimum ratio 4.5, configurable via `contrastMinRatio`; `contrastFailSeverity` maps ratio → severity (<3.0 error, <min warning, >=min info).
- **Layout overflow:** reuses `analyzeNodeLayoutDiagnostics` from `@layouthero/core` (M2-02/M2-03).
- **Token validity:** detects alias cycles and unknown alias references.
- **Dimensions:** validates geometry finiteness/bounds, min<=max, layout/sizing input validation.

## Verification

```
pnpm --filter @layouthero/quality lint   — tsc --noEmit: 0 errors
pnpm --filter @layouthero/quality test   — vitest: 18 passed (1 file)
pnpm run typecheck                       — 0 errors (12 workspaces)
pnpm test                                — all pass (quality 18, core 104, provider 85, task-composer 34, permissions 12, proposal 14, mcp 8, secrets 23, web 163, renderer 21, mcp-client 6, mcp-slice 3)
pnpm run build                           — OK (chunk-size warning only)
```

## M4 stage in progress

M4-01 (Deterministic quality rules) — complete, verified, evidence written.
Next: M4-02 (HTML/CSS/React exporters).
