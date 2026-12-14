# LayoutHero roadmap

Status: proposed, milestone-driven, no delivery dates promised. A milestone is complete only when its acceptance criteria have been demonstrated and relevant tests pass.

| Milestone | Scope | Acceptance criteria |
| --- | --- | --- |
| M0 — Engine decision | Evaluate reusable open-source engines vs minimal core | License review, written decision, repeatable layout/text/rendering spike |
| M1 — Editable web foundation | Document schema, canvas, layers, inspector, text, frame, rectangle, persistence | Create/edit/save/reload a frame; undo/redo; stable document round trip; keyboard navigation |
| M2 — Layout and components | Flex-like layout, constraints, tokens and basic component instances | Nested layout behaves at multiple widths; token change propagates; round-trip tests |
| M3 — MCP and AI | Command API, MCP server/client, provider adapters, preview and rollback | External client reads and proposes changes; invalid or unauthorized commands rejected; user can apply/undo; mock provider works without keys |
| M4 — Interoperability | Penpot and Figma adapter spikes; HTML/CSS and React export | Document supported subset; fixture import/export; explicit unsupported-field diagnostics; responsive output |
| M5 — Public alpha | Self-hosting, onboarding, docs, quality checks | Fresh installation from docs; end-to-end smoke tests; security checklist; tagged release |
| M6 — Collaboration | Presence, conflict handling, version history, sharing | Concurrent edits tested; access controls verified; recovery and export documented |
| M7 — Native expansion | Desktop, then tablet and mobile workflows | Shared model/commands; offline and local bridge tested; platform-specific UX |

## Scope boundaries

- Web is the first target; native clients follow validated web workflows.
- No commitment to full Figma/Penpot file compatibility or exact round-trip fidelity.
- No mandatory proprietary provider or paid API for basic editing.
- Prioritize one complete workflow over a broad feature checklist.
- Defer marketplace, real-time collaboration and multi-agent competition until the foundation is stable.

The first useful release should let a contributor independently create, edit, save and export a small project, and inspect or propose changes through MCP.
