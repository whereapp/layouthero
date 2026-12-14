# Proposed architecture

Status: design proposal, not implementation documentation. The canonical detailed engineering and milestone contract is [Production Master Plan / TECHNICAL.md](docs/production-plan/TECHNICAL.md); this file is the original high-level overview. Choose technologies after an engine spike and record decisions in ADRs.

## System boundaries

```text
Web studio / future desktop and tablet
                |
          Editor SDK
                |
Document model -> Command engine -> layout/render adapters
                |                  |
       persistence/history      export adapters
                |
        MCP server / AI orchestrator
                |
        provider adapters / MCP client / host plugins
```

The document model is the source of truth. The renderer is a projection; AI, plugins and UI may not bypass command validation.

## Proposed repository layout

```text
apps/web/
packages/core/
packages/editor-sdk/
packages/layout-engine/
packages/renderer/
packages/ai-gateway/
packages/mcp-server/
packages/mcp-client/
packages/plugin-penpot/
packages/plugin-figma/
packages/exporters/
services/api/
docs/
```

Create packages only when needed. Start with a small TypeScript core and web spike. React/Vite, Canvas/SVG or a reusable renderer are candidates, not commitments. Assess existing editor engines for licensing, layout, fonts, performance, extensibility and maintenance before adopting one. A desktop wrapper such as Tauri may reuse the web client; native UI is a separate future decision.

## Document contract

- Versioned JSON document: project, pages, nodes, components, tokens and asset references.
- Nodes have stable IDs, types, hierarchy, geometry, layout and style. References must resolve and cycles must be rejected.
- Separate semantic layout intent from derived geometry; avoid making screenshots or generated code canonical.
- Represent fixed, fill and content-sized elements explicitly; introduce grid only when supported by tests.
- Validate on import and migration; preserve unknown fields only when safe and document unsupported features.

## Commands and transactions

Commands include create/update/move/delete node, set layout, set token, create instance and batch operations. Validate schema, permissions, references and expected revision before atomic application. Keep inverse operations or snapshots for undo; reject conflicting revisions rather than overwriting silently. Every entry point (UI, MCP, AI, plugin) uses the same service.

## Rendering and persistence

Measure text fidelity, font fallback, hit testing, zoom, nested layout and deterministic exports in the spike. Persist locally first with a versioned format and explicit export/import. Introduce server storage and real-time collaboration only after the standalone document contract is stable. Separate asset blobs from document metadata.

## Integration and code export

Host adapters translate a documented subset of the shared model to Figma and Penpot APIs; incompatible properties produce diagnostics. Code export should preserve layout semantics, component boundaries and token references. Do not promise arbitrary code round-trip or overwrite application code automatically.

## Quality gates

Unit tests for schema, layout, commands and migrations; fixture round trips for adapters; UI smoke tests for create/edit/save/undo; MCP authorization and malformed-input tests; accessibility and performance benchmarks with reproducible conditions. No production readiness claims until measured.
