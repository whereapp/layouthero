# Product specification
## Positioning
One portable design document; any compatible model; human or machine interface. Design, review and delivery share the same source of truth. No screenshot-only editor, mandatory AI subscription, provider lock-in or requirement to sign in for local work. No claim of superiority before evaluation.
## Audience and jobs
- Designer: edit frames precisely, manage reusable systems, compare changes and hand off without rebuilding.
- Builder/developer: generate a multi-screen UI, reuse code components, validate responsive behavior and export useful code.
- Beginner: choose a starter, receive optional guidance, complete a task without learning advanced editor vocabulary.
- Agent/integrator: discover typed operations, read compact scoped context, propose validated edits, render/test/export headlessly.
- Team: share decisions, inspect changes, recover versions, self-host with private data.
Guided, Professional and Developer modes adjust navigation density, hints and defaults, not feature permissions or document format. Switch mode freely. No artificial lock-in.
## Core journeys
J1 local: Projects > New > blank > create frame/text/shape > adjust layout > undo > save > reopen > export.
J2 AI: brief/selection > choose provider and scope > preview cost/context > generate proposal > inspect diff > apply or reject > undo.
J3 agent: local CLI/MCP opens authorized project > reads scoped context > proposes operations > human or scoped policy approves > apply atomically > render/export.
J4 product: brief > requirements > screen/state inventory > flow > explore alternatives > select/merge > design > quality gate > handoff.
J5 interoperability: import supported format with diagnostics > editable document > export subset > verify fixture and report unsupported features.
J6 team: invite > role check > concurrent edits > conflict resolution > comments > checkpoint > export.
## Scope and releases
M0 decide engine and verify licenses. M1 local editor and SDK/CLI vertical slice. M2 auto layout, reusable components/tokens and assets. M3 mock-first AI, MCP server/client, provider gateway, diff, scoped approvals and rollback. M4 basic responsive/accessibility checks and HTML/CSS/React export; plugin compatibility spikes. M5 public alpha hardening, install docs, offline/local, optional self-hosted service. M6 beta/V1 full Plan, Explore, coverage, prototype, branch/merge, hosted/team workflow and verified host adapters. M7 desktop; M8 tablet and mobile; M9 optional extension ecosystem and advanced visual verification. M1–M5 are the alpha critical path. M6 may be split into several releases.
Public alpha definition: user can create editable responsive project locally, save/reopen, change through an external authorized MCP client, review/reject/apply and undo, render/export, run basic quality checks and install from documented clean checkout. Mock provider always works; at least one real API adapter plus one independently tested compatible endpoint. No dependence on an enterprise service. Remote/team features not required for alpha.
## Explicit non-goals
Not a Figma clone, arbitrary code-to-design reverse engineering, exact proprietary format round-trip, unlimited autonomous actions, real-time collaboration before revision correctness, native phone precision editing, full browser automation or arbitrary customer website adaptation in alpha. No medical, legal or business claims through generic AI output.
## Extension and OSS strategy
Apply [AGPL-3.0-only](../../LICENSING.md) to original core, CLI, MCP, editor, import/export and self-hosting code. Independently authored SDK packages may carry explicit MIT terms after review. Respect upstream terms. Optional paid hosting, managed AI and support are future business decisions; no artificial limitations in local core. Publish reproducible examples and benchmark methodology; never fake stars or usage. Website adaptation and company-specific connectors are separate extensions; do not copy private employer/client data or IP without permission.
## Success metrics (targets, not measured)
Activation: first successful local frame creation within 2 minutes for initial usability cohort; at least 80% complete basic edit/save/export without assistance. Agent: zero silent data loss, deterministic operations; compare tokens, time, errors and human blind-rated quality with and without tools. Retention and adoption tracked only with opt-in aggregate telemetry; local default off. Initial study at least five participants per designer/developer/beginner cohort; report actual results and revise thresholds with evidence.
