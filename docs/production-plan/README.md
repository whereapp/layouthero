# LayoutHero — Production Master Plan (V3.1)
Status: implementation baseline proposed for maintainer review, 2026-12-14. Approved direction: Cloud Studio V3, web first, MIT, optional provider-neutral AI and MCP. This is a specification, not a release or a claim of implemented features.

## Start here
1. [Product](PRODUCT.md): audience, boundaries and release scope.
2. [UX/UI](UX-UI.md): final navigation, responsive behavior and interaction contracts.
3. [UI library](UI-LIBRARY.md): component inventory, tokens, variants and state rules.
4. [Screen matrix](SCREENS.md): all 65 V3 reference IDs, acceptance, states, owning backlog task; additional production surfaces.
5. [Architecture](TECHNICAL.md): ADR gate, document/API contracts, storage, renderer and portability.
6. [Agent platform](AI-MCP.md): provider adapters, MCP, CLI, SDK and proposal state machine.
7. [Quality, security and release](QUALITY.md): test plan, threat model, deployment, benchmarks.
8. [Execution backlog](BACKLOG.md), [backlog.json](backlog.json): dependency-ordered tasks and acceptance.
9. [Implementation handoff](HANDOFF.md): development workflow and definition of done.
10. [UI state samples](ui-states.html): static companion visual reference (not a complete component library or working editor).

Visual reference: [V3 prototype](../../design/master-design-v3/index.html), [V3 screen contracts](../../design/master-design-v3/MASTER-DESIGN.md), [tokens](../../design/master-design-v3/design-tokens.json). V3 is the baseline; this plan supersedes older conflicting navigation, sequencing, and scope suggestions. Existing visual prototype remains unchanged: the five-stage shell and detailed state designs are requirements for implementation, not already finished new 65 mockups.

M0 is the first executable engineering task. Freeze semantic contracts before committing to a renderer. Begin production UX and engine spike in parallel; never block the first usable vertical slice on implementing all 65 screens. The roadmap is deliberately dependency-based, not a delivery-date promise. External integration fidelity, user acceptance, brand clearance, exact renderer and package versions remain verification gates.
