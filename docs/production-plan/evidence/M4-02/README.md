# M4-02 Evidence — HTML/CSS and React Exporters

**Backlog Item:** `M4-02` — HTML/CSS and React exporters.
**Stage:** M4.
**Depends:** `M2-06` (Layout and library gate — complete), `M1-11` (SDK/CLI local vertical slice — complete).
**Status:** Complete.

## Package

`@layouthero/export` at `packages/export/`, registered in `pnpm-workspace.yaml`. Depends on `@layouthero/core`.

## Files

| File | Purpose |
|------|---------|
| `src/types.ts` | Export format/options/result/diagnostic types, supported kinds/layouts |
| `src/html.ts` | HTML/CSS semantic export + React TSX export |
| `src/index.ts` | Public API barrel |
| `src/export.test.ts` | 8 tests covering HTML and React export |

## Design

### HTML/CSS Export

- **Semantic HTML:** Each LayoutHero node becomes a `<div>` with classes `lh-node`, `lh-kind-<kind>`, `lh-id-<id>`.
- **Inline CSS:** Absolute positioning, geometry (width/height/min/max), layout (flex direction/gap/padding/align), paint (background-color), transform (rotation).
- **CSS Custom Properties:** Token bindings resolved to `--lh-token-<id>` variables in `:root`.
- **Unsupported kinds/layouts:** Rendered as generic `<div>` with `display: block` and a diagnostic warning.
- **Wrap/Grid:** Not supported in alpha; render as block with diagnostic.

### React Export

- **React.createElement:** Each node becomes a React component (`LH<id>`) using `React.createElement` with inline styles and className.
- **TokenContext:** React context for token values, importable by consumers.
- **Component per node:** One exported component per root node, with children rendered as nested components.

### Diagnostics

| Rule | Severity | Trigger |
|------|----------|---------|
| `UNSUPPORTED_NODE_KIND` | warning | Node kind not in {frame, group, rect, ellipse, text, image, instance} |
| `UNSUPPORTED_LAYOUT_KIND` | warning | Layout kind not in {none, row, column} |
| `UNRESOLVED_TOKEN` | warning | Token binding references unknown token |

## API

```typescript
exportHtml(document, options) → ExportResult
exportReact(document, options) → ExportResult
```

Options: `{ format: "html" | "react", width?, includeTokens?, includeComponents?, prettyPrint? }`

Result: `{ format, revision, documentId, files: [{path, content}], diagnostics, supported, generatedAt }`

## Verification

### Tests (`packages/core/src/export.test.ts` — 8 tests)

| Test | Result |
|------|--------|
| isSupportedKind — basic kinds | PASS |
| isSupportedKind — rejects unsupported | PASS |
| isSupportedLayout — row/column/none | PASS |
| isSupportedLayout — rejects wrap/grid | PASS |
| exportHtml — valid HTML document | PASS |
| exportHtml — includes CSS for nodes | PASS |
| exportHtml — handles empty document | PASS |
| exportReact — valid React TSX | PASS |

### Full Workspace Validation

```
pnpm run typecheck  — 0 errors (14 workspaces)
pnpm test           — all pass (export 8, core 112, quality 18, provider 85, task-composer 34, permissions 12, proposal 14, mcp 8, secrets 23, web 163, renderer 21, mcp-client 6, mcp-slice 3)
pnpm run build      — OK (chunk-size warning only)
cargo test          — all Rust tests pass
```

## M4 Stage Progress

M4-01 (Deterministic quality rules) — complete.
M4-02 (HTML/CSS and React exporters) — complete.
Next: M4-03 (Handoff package), M4-04 (Figma/Penpot adapter feasibility), M4-05 (Local developer CLI audit/export), M4-06 (Delivery gate).
