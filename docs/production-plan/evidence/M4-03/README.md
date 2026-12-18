# M4-03 Evidence — Handoff Package

**Backlog Item:** `M4-03` — Handoff package.
**Stage:** M4.
**Depends:** `M4-01` (Deterministic quality rules — complete), `M4-02` (HTML/CSS and React exporters — complete).
**Status:** Complete.

## Package

`@layouthero/handoff` at `packages/handoff/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`, `@layouthero/quality`, `@layouthero/export`.

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | HandoffReport, HandoffFinding, ExportMetadata, UnresolvedFinding, HandoffOptions types |
| `src/handoff.ts` | generateHandoffReport, serializeHandoff, handoffFileName |
| `src/index.ts` | Public API barrel |
| `src/handoff.test.ts` | 7 tests covering complete/partial/blocked statuses, metadata, serialization, filename |

## Design

### Handoff Report

Combines quality audit (`@layouthero/quality`) + export result (`@layouthero/export`) into a single handoff artifact. Local download only — no remote push.

**Status logic:**
- `blocked` — any `error`-severity finding
- `partial` — only `warning`-severity findings
- `complete` — no findings

**Findings sources:**
- `quality` — from `auditDocument` (overflow, contrast, token validity, dimensions)
- `export` — from `exportHtml`/`exportReact` (unsupported node kinds, layouts, unresolved tokens)

**Unresolved findings:** errors/warnings with reason "No resolution applied in handoff artifact", optional exception if `failOnErrors: false`.

### API

```typescript
generateHandoffReport(document, options) → HandoffReport
serializeHandoff(report) → string
handoffFileName(documentId, revision) → string
```

Options: `{ includeQuality?, includeExport?, includeUnresolved?, failOnErrors? }`

## Verification

### Tests (`packages/handoff/src/handoff.test.ts` — 7 tests)

| Test | Result |
|------|--------|
| complete report for clean document | PASS |
| blocked report on quality errors | PASS |
| partial report on warnings | PASS |
| includes metadata | PASS |
| can disable quality or export | PASS |
| serializeHandoff produces valid JSON | PASS |
| handoffFileName deterministic | PASS |

### Full Workspace Validation

```
pnpm run typecheck  — 0 errors (14 workspaces)
pnpm test           — all pass (handoff 7, export 8, quality 18, core 112, provider 85, task-composer 34, permissions 12, proposal 14, mcp 8, secrets 23, web 163, renderer 21, mcp-client 6, mcp-slice 3)
pnpm run build      — OK (chunk-size warning only)
cargo test          — all Rust tests pass
```

## M4 Stage Progress

M4-01 (Deterministic quality rules) — complete.
M4-02 (HTML/CSS and React exporters) — complete.
M4-03 (Handoff package) — complete.
Next: M4-04 (Figma/Penpot adapter feasibility), M4-05 (Local developer CLI audit/export), M4-06 (Delivery gate).
