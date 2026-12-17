# LayoutHero — Production Master Plan (V3.1)
Status: implementation baseline proposed for maintainer review, 2026-12-14. Approved direction: Cloud Studio V3, web first, AGPL-3.0-only, optional provider-neutral AI and MCP. This is a specification, not a release or a claim of implemented features.

## Live progress

[Master delivery tracker (#2)](https://github.com/whereapp/layouthero/issues/2) is the single source for the live checklists, stage gates, blockers and evidence. [Tracking rules](../../PROJECT-TRACKER.md). This folder continues to define acceptance, not independent status counts.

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

## Visual completion pass V3.1

[Production reference V3.1](../../design/master-design-v3.1/README.md) extends the V3 base with revised shell/dashboard, five contextual editor examples, 69 named component specimens and 72 selectable scenario states covering the 17 supplemental surface families. It supersedes the earlier 12-sample `ui-states.html` as the visual companion. Existing requirements and 60-task dependency order remain unchanged. Actual component stories, all applicable per-route states, real integrations, M0 engine/license audit, cross-browser, full WCAG/manual accessibility and usability research remain explicit gates.

## Proposed native engine alternative

See [Native Engine 1.0](../native-engine/README.md) and [ADR-0002](../adr/0002-native-engine-direction.md). All original scope, dependencies and work package IDs remain authoritative; [the crosswalk](../native-engine/milestone-crosswalk.json) adds native acceptance criteria without marking any task complete. No production scaffolding is authorized by this proposal.

## Competitive advantage and delivery supplement (proposed)

[Competitive plan](../competitive/README.md) translates the researched market into 42 acceptance slices mapped to the original task IDs, with a controlled comparison contract and UX/business hypotheses. Existing scope, route reference, parent dependencies, M0 gate and release authorization remain unchanged. Review explicitly before enforcing supplementary targets.
