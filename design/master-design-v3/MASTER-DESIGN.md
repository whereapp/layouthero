# LayoutHero — Master Design V3 / Cloud Studio

**Status:** high-fidelity offline UX prototype and implementation specification. Not a functioning design engine. All example data is fictional; API, MCP, Git and host-plugin operations are not connected. UI language: English; production must support localization. Project license remains MIT; confirm licenses of any future engine and dependencies. This package is a design reference, not production implementation.

## Product principle

One portable document connects product intent, screen requirements, explorations, production design, validation and developer handoff. The source of truth is editable structured data rather than screenshots, generated code or chat history. Humans, plugins and agents use the same validated command API. AI is optional; the core editor must be fully usable offline without a provider.

### Navigation and mental model

Projects → Plan → Explore → Studio → Validate → Deliver is a non-linear workflow. Library, AI and Connect are cross-cutting workspaces. Users may enter Studio directly. Keep project, branch and selected node stable between workspaces; deep links encode project/page/node/revision where appropriate. The prototype `#view-N` routes are a mockup catalog, not the production routing scheme. In production, the global command palette searches commands, assets, screens and nodes, not just mockup IDs. The catalog is for reviewers and implementers only.

- Plan: requirements, user journeys, screen inventory, design decisions and evidence.
- Explore: competing interaction strategies, explicit constraints, separate branches, selective merge.
- Studio: selection, layers, layout, properties, canvas, component editing. Inspector never disappears merely because AI is active.
- AI: task-based work, scoped context, run history, permission decisions, operation review. Proposals appear as a non-blocking strip in Studio, not a chatbot that monopolizes the inspector.
- Validate: deterministic checks (overflow, token references, etc.) distinct from heuristic AI guidance. Coverage tracks screen/state pairs.
- Deliver: inspect, map, export, package and hand off without silently rewriting existing repositories.

## Visual system

| Token | Light | Dark |
|---|---|---|
| background | #F8F9FC | #181B25 |
| panel | #FFFFFF | #202431 |
| raised | #F3F4F9 | #292E3E |
| hover | #ECEEFA | #343A50 |
| line | #DFE3ED | #3B4256 |
| text | #20243B | #F4F5FB |
| muted | #58637B | #BAC2D7 |
| faint | #65718A | #A3ADC7 |
| accent | #5849D5 | #B2A9FF |
| on-accent | #FFFFFF | #1C1743 |
| warning | #94530F | #F4C278 |
| danger | #B33E47 | #FFA6A4 |
| canvas | #EDF0F6 | #282D3B |
| success | #08775B | #80DCB8 |
| control | #8490A8 | #717D9D |
| selection | #EDEAFF | #302D51 |

Cloud Studio is light-first, with an optional cool dark theme. Brand indigo #6558ED is used in the mark; interactive foreground #5849D5 improves contrast on light surfaces. Workspace stage accents (Plan blue, Explore violet, Studio indigo, AI orchid, Validate green, Deliver amber) distinguish contexts in light mode, not semantic success/error. Dark mode uses the shared accent. Use semantic tokens in design-tokens.json; never recolor customer documents when changing chrome. Typography: Inter/Geist or system fallback; body 14/21, labels 12/18, page headings 36, display 56. Compact tools, flat white panels, soft canvas, restrained shadow and larger cards in planning/home. Distinct dashboard preview art for Forma, Atlas, Northline; examples remain synthetic and only Forma has a demonstrated editing flow. New mark uses a nested offset layout inside indigo square; brand clearance not performed. SVG icons used in navigation/rail; remaining glyphs are prototype placeholders.

## Responsive shell and input

At 1440+ use 60px global header, 224px module sidebar; Studio uses 48px tool rail, 210px layers, flexible canvas and 292px inspector. On Studio, module navigation is available through the command palette and workspace navigation. At 1150px compress chrome and make canvas scroll/pan; allow user resizing panels (min 160px layers, 240px inspector). At <850px collapse navigation to a drawer; prioritize view, review and simple edits. Mobile prototype has explicit Layers and Props drawers; production must implement full keyboard/focus behavior and preserve panel state across edits. Full tablet precision editing is a later milestone. Layout must be usable at 200% zoom where applicable; canvas interaction can have documented essential two-dimensional exceptions. Mouse/trackpad: wheel pan, Ctrl/Cmd+wheel zoom, Space+drag pan; touch: pinch zoom and two-finger pan. Avoid browser shortcut collisions; discover and remap shortcuts. Never intercept text-input shortcuts globally.

## Component contracts and state rules

Button: default, hover, pressed, focus, disabled (reason), pending (label retained). Field: default, focused, edited, invalid (inline error), read-only, disabled, pending. Checkbox: checked/unchecked/mixed, keyboard accessible, status text for permissions. Tabs: ARIA tab semantics, arrows, roving tabindex. List/tree: selection separate from focus, expand/collapse, multiselect, rename, drag alternative via keyboard, virtualize large lists. Canvas: empty, active selection, multi-selection, locked node, hidden layer, missing font/asset, render failure, conflicting edit. Dialog: focus trap, accessible title, Escape when safe, restore focus; destructive actions explicit. Toast: non-blocking, aria-live, undo action when appropriate; critical errors remain inline. Progress: determinate only when denominator known; cancel when supported; show last known phase on disconnection. Never encode status by color alone. Loading skeleton should preserve geometry and not obscure previously loaded data. Respect reduced motion.

### Motion

Hover 100–120 ms; selection 120–160 ms; panel opening 160–220 ms; modal 180–220 ms; use ease-out, avoid layout jitter and animate transform/opacity only where possible. Canvas pan/zoom immediate, no artificial latency. Reduced motion removes non-essential animation. AI streaming updates must not steal focus or scroll if user is inspecting earlier content. Preserve viewport when a proposal is applied.

## Data, commands and safety

Stable IDs for project/page/node/component/token/requirement/state/branch/revision/task/proposal. Use versioned document schema and atomic validated transactions. A proposal captures baseRevision, operations, affected IDs, source, permission scope, diagnostics and estimated cost if available. Preview by rendering proposed state in isolation; apply selected operations only if dependencies and current revision validate. On conflict, refresh/rebase with explicit review; never silently replace the document. Undo creates inverse transaction. Maintain project-level activity log; do not log secrets or raw private content by default.

Provider settings: type, endpoint, model, capabilities, timeout, budget, credential reference; secrets encrypted server-side or stored in OS keychain/local secure storage, never project JSON. Hosted endpoint validation, SSRF protections, per-project auth, permission checks on every tool call, output size caps, rate limits, revocation. MCP server and client via supported official SDK/transport. Browser does not spawn stdio; local bridge is a separately installed trusted process. External actions require clearly displayed destination/data/permission. No arbitrary shell/network/tool execution by default; treat tool output as untrusted. Support mock provider for tests and offline authoring. Provider support must be verified, not implied by an arbitrary base URL. Git: preview files/diff and branch; explicit authorization before commit/push; no overwrite of human changes.

## Shared screen-state matrix

Each route must define default, loading, empty, error, offline and permission-denied variants where meaningful. Local editing remains enabled offline; remote features show explicit unavailable/retry status. For a new empty project show a blank canvas and quick actions, not fabricated content. For filtered results show clear-filter and search query. For failed import show diagnostics and no partial mutation. For saves show local dirty/saving/saved/error and retry. For proposals show pending/streaming/review/applied/rejected/conflict/cancelled; document remains unchanged until validated application. For audit show not run/running/findings/clean/stale/manual verification. For connections show not configured/connecting/connected/degraded/expired/revoked with last successful check; never show connected before verification. For export show format, target, progress, diagnostics, success with artifact, failure without fake files. Full production state variants are specified below but not all rendered in the prototype. V3 retains the 65 route contracts and shared templates from V2, refines the entire chrome, and reworks key dashboard, editor and navigation surfaces; it is not 65 independently redesigned production screens.

## Implementation sequence

1. M0: Compare engine candidates, verify licenses, prototype text/layout/rendering, record ADR.
2. M1: Build document schema, validated command engine, editing, local persistence, undo/redo and accessible shell; implement without AI.
3. M2: Components, tokens and responsive layout; golden fixtures and round-trip tests.
4. M3: Mock provider, MCP server/client and proposal review; enforce scoped permissions, revision check, atomic operations, cancellation and rollback.
5. M4: Export HTML/CSS and React with diagnostics, then Penpot/Figma adapter spikes.
6. M5: Public alpha with tested installation, documentation, accessibility and performance review.

Do not implement every route before the first working vertical slice. Keep catalog navigation and sample data out of production UI. Do not copy demonstration-only behaviors into production (e.g. mock apply mutates two visual properties together; examples share one project context). Use route contracts as acceptance criteria, not claims of completeness.

## Screen-by-screen implementation contract

All 65 mockups are in `index.html`; each can be opened via `index.html#view-N`. Screens share design patterns deliberately. Each specification below names the target production behavior, not an assertion that it is implemented.

### Onboarding

#### 01. Welcome

- **Purpose:** Choose how you want to work.
- **Visible content:** Start from a brief — Guided product planning; Blank canvas — Full creative control; Import a design — Bring an existing project.
- **Interaction:** Choose guided, blank or import; route to setup with choice retained.
- **Exceptions:** No login or provider required for local mode.
- **Acceptance:** User can start a blank project without AI.

#### 02. Workspace setup

- **Purpose:** Create a local-first workspace or join a team.
- **Visible content:** Workspace name — Studio North; Storage — Local workspace; Team access — Private.
- **Interaction:** Choose local or hosted workspace; validate name and create only on explicit submit.
- **Exceptions:** Name conflict, unavailable storage, invitation invalid.
- **Acceptance:** A created workspace opens with correct access scope.

#### 03. Work preference

- **Purpose:** Adapt the interface to your experience.
- **Visible content:** Guided — Step-by-step, with contextual help; Professional — Full controls and keyboard shortcuts; Developer — Code, components and MCP first.
- **Interaction:** Set Guided, Professional or Developer preference; switch later in settings.
- **Exceptions:** Default Professional if skipped; preferences reversible.
- **Acceptance:** Switching mode changes assistance, never document data.

#### 04. First project

- **Purpose:** Set the scope before starting a project.
- **Visible content:** Project name — Forma; Platform — Mobile application; Starting point — Product brief.
- **Interaction:** Create project with platform, starter and units; create initial page atomically.
- **Exceptions:** Invalid name, duplicate, save failure.
- **Acceptance:** Opening created project restores exact platform and starter.

#### 05. Connect a model

- **Purpose:** AI is optional. Configure a provider or skip.
- **Visible content:** Provider — OpenAI-compatible; Base URL — https://api.example.com/v1; Model ID — your-model; Credential — Not configured.
- **Interaction:** Select provider, enter credential securely, test capabilities, or skip.
- **Exceptions:** Invalid key, timeout, unsupported model, denied permissions.
- **Acceptance:** Successful test is required before connected status; skip works.

#### 06. Import wizard

- **Purpose:** Choose a file and inspect compatibility before import.
- **Visible content:** LayoutHero JSON — Native document; SVG — Vector shapes; Figma / Penpot — Adapter required.
- **Interaction:** Pick file, parse in isolation, report unsupported features, confirm import.
- **Exceptions:** Invalid format, too large, missing fonts, partial fidelity.
- **Acceptance:** No document created until confirmation; diagnostics retained.

### Dashboard

#### 07. Projects home

- **Purpose:** Find recent work and resume where you stopped.
- **Visible content:** Forma — Personal finance · 12 screens; Atlas — Travel planning · 8 screens; Northline — Design system · 24 components.
- **Interaction:** Open recent project, create/import; show last edited and local/remote state.
- **Exceptions:** No projects, offline remote, deleted project.
- **Acceptance:** One action resumes last working context.

#### 08. All projects

- **Purpose:** Browse, search and filter the workspace.
- **Visible content:** Forma — Mobile application · Active; Atlas — Web application · Draft; Northline — Library · Active; Sandbox — Experiments · Draft.
- **Interaction:** Search, filter, sort and open; project actions via explicit menu.
- **Exceptions:** Empty results, access revoked, rename conflict.
- **Acceptance:** Search and filters persist; actions honor permissions.

#### 09. Templates

- **Purpose:** Start with an editable, documented structure.
- **Visible content:** SaaS dashboard — Desktop · 6 screens; Mobile onboarding — Mobile · 5 screens; Commerce checkout — Responsive · 7 screens.
- **Interaction:** Preview template with attribution, platform, screens and dependencies; duplicate.
- **Exceptions:** Missing assets, incompatible template version.
- **Acceptance:** Copy has new IDs and leaves source unchanged.

#### 10. Project overview

- **Purpose:** See progress, decisions and recent activity.
- **Visible content:** Screen coverage — 12 of 16 planned; Open proposals — 3 awaiting review; Design system — 24 components; Next milestone — Complete onboarding.
- **Interaction:** Open project status, requirements coverage, pending proposals and last activity.
- **Exceptions:** New project, stale audit, no activity.
- **Acceptance:** Metrics derive from real documents and tasks, not placeholder scores.

#### 11. Project settings

- **Purpose:** Configure access, storage and default project behavior.
- **Visible content:** Project name — Forma; Default branch — main; Visibility — Private; Default units — px.
- **Interaction:** Edit name/default branch/access settings; warn before visibility changes.
- **Exceptions:** Unauthorized, invalid branch, conflicting settings.
- **Acceptance:** Saved values persist; cancel leaves them unchanged.

### Product planning

#### 12. Product brief

- **Purpose:** Turn an idea into a structured, shared design brief.
- **Visible content:** Product goal — Help people build healthier financial habits; Audience — First-time budgeters and young professionals; Success criteria — Understand balance and next action in seconds; Constraints — Mobile-first, accessible, no financial jargon.
- **Interaction:** Edit brief; generate a draft optionally; save as accepted revision.
- **Exceptions:** Unsaved edits, invalid constraints, model unavailable.
- **Acceptance:** Accepted brief becomes scoped agent context with version ID.

#### 13. Audience & scenarios

- **Purpose:** Tie design decisions to real user needs.
- **Visible content:** Alex · Beginner — Needs guidance and a clear next step; Sam · Power user — Needs quick access to balances and trends; Jordan · Returning user — Needs confidence and minimal friction.
- **Interaction:** Add personas/scenarios and link requirements; mark assumptions.
- **Exceptions:** Missing evidence, duplicate scenario.
- **Acceptance:** Each scenario has a source or explicit assumption label.

#### 14. Product map

- **Purpose:** Connect screens, requirements and actual design frames.
- **Visible content:** Welcome — Entry; Create account — Authentication; Personalize — Preferences; Overview — Core; Insights — Analysis; Goals — Action.
- **Interaction:** Create/reorder/connect screen nodes; inspect requirements and open linked canvas.
- **Exceptions:** Dangling link, missing frame, invalid connection.
- **Acceptance:** Selecting node opens corresponding editable frame or create-frame action.

#### 15. Screen inventory

- **Purpose:** Track which screens and states exist.
- **Visible content:** Welcome — Ready; Create account — In progress; Overview — Ready; Insights — Ready; Goals — Missing; Recovery — Missing.
- **Interaction:** Search screen inventory; create missing screen or state; link to frame IDs.
- **Exceptions:** Unlinked frame, duplicated screen ID.
- **Acceptance:** Coverage recalculates on link changes.

#### 16. Requirements & traceability

- **Purpose:** Link requirements to screen IDs and evidence.
- **Visible content:** REQ-01 · Understand balance — Overview · Covered; REQ-02 · Create a goal — Goals · Partial; REQ-03 · Recover access — Recovery · Missing; REQ-04 · Offline feedback — Overview · Missing.
- **Interaction:** Edit requirement, priority, acceptance evidence and linked screens.
- **Exceptions:** Uncovered requirement, orphan reference.
- **Acceptance:** Every covered requirement links to existing evidence.

#### 17. Decision memory

- **Purpose:** Keep accepted decisions available to humans and agents.
- **Visible content:** Use plain-language categories — Accepted · linked to REQ-01; Primary navigation has 4 destinations — Accepted · overview; Avoid financial advice claims — Accepted · global; Consider biometric login — Proposed · authentication.
- **Interaction:** Record decision, rationale, source, status, superseded-by; include accepted decisions in AI context.
- **Exceptions:** Conflicting decision, superseded, unapproved.
- **Acceptance:** Agent sees current accepted decision, not obsolete one.

### Design editor

#### 18. Canvas overview

- **Purpose:** Edit real nodes in an uncluttered professional workspace.
- **Visible content:** Overview — 390 × 844; Insights — 390 × 844; Goals — 390 × 844.
- **Interaction:** Pan/zoom, create/select frames, open inspector, save and undo.
- **Exceptions:** Empty canvas, lost asset, read-only project.
- **Acceptance:** Manual frame creation/edit/reload works without model.

#### 19. Frame & layer editing

- **Purpose:** Select, rename, reorder and inspect nodes.
- **Visible content:** Overview — Frame; Header — Group; Balance card — Component; Transactions — Auto layout.
- **Interaction:** Rename/reorder/group/lock/hide nodes; use keyboard alternative to drag.
- **Exceptions:** Locked ancestor, invalid hierarchy/cycle.
- **Acceptance:** Tree and canvas selection synchronized; undo restores hierarchy.

#### 20. Auto layout

- **Purpose:** Set gap, padding, alignment and sizing constraints.
- **Visible content:** Balance card — Vertical stack; Width — Fill; Height — Hug; Gap — 12.
- **Interaction:** Edit axis/gap/padding/alignment/fixed-fill-hug; recompute geometry.
- **Exceptions:** Impossible constraints, overflow, invalid value.
- **Acceptance:** Layout recomputes deterministically and supports undo.

#### 21. Responsive lab

- **Purpose:** Test the same layout at multiple widths.
- **Visible content:** Compact — 320; Phone — 390; Tablet — 768; Desktop — 1440.
- **Interaction:** Render same document at multiple widths; inspect overflow and select breakpoint.
- **Exceptions:** Unsupported breakpoint, missing fonts, overflow.
- **Acceptance:** Changing canonical node updates all previews; no forked copies.

#### 22. Typography & text

- **Purpose:** Edit content and reusable typography tokens.
- **Visible content:** Good morning, Alex — Heading; Total balance — Label; Transactions — Body.
- **Interaction:** Edit text, font, style/token, alignment and line-height; show fallback.
- **Exceptions:** Missing font, truncation, unavailable glyph.
- **Acceptance:** Text edits and token references survive export/reload.

#### 23. Vector & shape tools

- **Purpose:** Draw and edit shapes, fills and strokes.
- **Visible content:** Balance chart — Vector; Card background — Rectangle; Trend icon — Path.
- **Interaction:** Create vector/shape, edit geometry/fill/stroke; snap and constrain.
- **Exceptions:** Unsupported vector commands, invalid path.
- **Acceptance:** Geometry round-trip preserves intended shape within tolerance.

#### 24. Component instance

- **Purpose:** Inspect inherited properties and controlled overrides.
- **Visible content:** Balance card — Instance; Variant — Default; State — Positive; Override — Amount.
- **Interaction:** Inspect source and variant; override only permitted props; reset override.
- **Exceptions:** Missing source, invalid variant, detached instance.
- **Acceptance:** Source update propagates except intentional overrides.

#### 25. Asset browser

- **Purpose:** Search and place local images, icons and vectors.
- **Visible content:** Wallet — Icon; Chart — Icon; Avatar — Image; Illustration — SVG; Arrow — Icon; Logo — Vector.
- **Interaction:** Search assets, preview license and dimensions, place selection.
- **Exceptions:** Missing asset, import too large, failed download.
- **Acceptance:** Placed node references stable asset ID and license metadata.

#### 26. Prototype connections

- **Purpose:** Connect interactive screens and preview journeys.
- **Visible content:** Overview — Start; Add transaction — Overlay; Confirm — Success; Insights — Navigate; Goals — Navigate; Back — Return.
- **Interaction:** Connect triggers to destinations/overlays; validate missing targets.
- **Exceptions:** Dangling edge, invalid event, circular flow warning.
- **Acceptance:** Preview follows defined connections and supports back navigation.

#### 27. Present & preview

- **Purpose:** Preview the experience without editing chrome.
- **Visible content:** Overview — Default; Insights — Next; Goals — Next.
- **Interaction:** Present selected start frame; navigate interactions and reset prototype.
- **Exceptions:** No start frame, missing destination.
- **Acceptance:** User tests journey without editing canonical data.

#### 28. Version history

- **Purpose:** Inspect revisions and restore via a new checkpoint.
- **Visible content:** Current draft — Working tree; v0.3 · Responsive fixes — Today; v0.2 · First components — Yesterday; v0.1 · Initial flow — Earlier.
- **Interaction:** Compare revisions, name checkpoint, restore with new revision.
- **Exceptions:** Conflicting remote revision, history unavailable.
- **Acceptance:** Restore preserves previous history and can itself be undone.

#### 29. Keyboard & command palette

- **Purpose:** Find commands without leaving the canvas.
- **Visible content:** Create frame — F; Text tool — T; Search layers — Ctrl+K; Toggle panels — Tab; Undo — Ctrl+Z; Export selection — Ctrl+Shift+E.
- **Interaction:** Search commands by label/shortcut; show unavailable reason; execute within scope.
- **Exceptions:** No match, shortcut conflict, restricted command.
- **Acceptance:** Keyboard-only access to all supported core commands.

### Agent workspace

#### 30. Agent workspace

- **Purpose:** Give agents scoped tasks with explicit project context.
- **Visible content:** Improve Overview at 320px — Ready; Create missing empty states — Draft; Audit token usage — Draft.
- **Interaction:** Compose scoped task; choose provider, context and budget; run or save draft.
- **Exceptions:** No model, empty prompt, budget exhausted.
- **Acceptance:** Run requires explicit scope and credentials; offline mock supported.

#### 31. Context composer

- **Purpose:** Choose what an external model can read.
- **Visible content:** Selected frame — Overview; Design tokens — Core library; Product brief — Accepted requirements; Assets — Excluded; Repository code — Excluded.
- **Interaction:** Select readable nodes, brief, tokens/assets; preview size and destination.
- **Exceptions:** Context too large, forbidden data, stale selection.
- **Acceptance:** Excluded data absent from outgoing model request.

#### 32. Task run & progress

- **Purpose:** Inspect actual tool calls, output and cancellation.
- **Visible content:** Read scoped node tree — Completed; Check layout constraints — Completed; Propose operations — Waiting for review; Apply operations — Not started.
- **Interaction:** Stream task status and tool calls; cancel; open resulting proposal.
- **Exceptions:** Timeout, failed tool, cancellation, partial stream.
- **Acceptance:** No canonical mutation during generation; event log records result.

#### 33. Visual diff

- **Purpose:** Compare changes before touching the document.
- **Visible content:** Padding 16 → 20 — Layout; Heading 28 → 26 — Typography; Action row wraps — Responsive.
- **Interaction:** Render before/after from base revision; highlight changed nodes; filter operations.
- **Exceptions:** Stale base, invalid patch, unavailable render.
- **Acceptance:** Diff is generated from actual operations, not unrelated artwork.

#### 34. Proposal review

- **Purpose:** Approve selected operations or reject the batch.
- **Visible content:** Update card padding — Node balance-card; Change heading token — Node greeting; Wrap action buttons — Node actions; Add missing description — Node chart.
- **Interaction:** Select dependency-valid ops; approve/reject; atomic apply with revision check.
- **Exceptions:** Dependency missing, conflict, permission revoked.
- **Acceptance:** Applied set matches approved set; inverse transaction available.

#### 35. Agent permissions

- **Purpose:** Limit tools, scope and external data access.
- **Visible content:** Read current project — Allowed; Propose edits — Allowed; Apply edits without approval — Denied; Export externally — Denied; Read repository — Denied.
- **Interaction:** Grant read/propose/apply/export scopes by project; expire and revoke.
- **Exceptions:** Unauthorized, denied, expired grant.
- **Acceptance:** Revoked grants fail immediately on next tool call.

#### 36. Run history & costs

- **Purpose:** Inspect estimates, actual usage and recorded decisions.
- **Visible content:** Responsive audit — Mock · 3 operations; Generate empty states — Not run; Token review — Mock · 2 findings; Monthly budget — Not configured.
- **Interaction:** Show per-run usage, model, estimate/actual status and budget; filter history.
- **Exceptions:** Missing provider usage, unknown price, exceeded budget.
- **Acceptance:** Unknown costs marked unknown; estimates not presented as invoices.

#### 37. Agent error & recovery

- **Purpose:** Recover from a failed task without losing edits.
- **Visible content:** Provider timeout — No document changes applied; Retry — Use same scoped context; Switch model — Choose a compatible provider; Keep editing — Work offline.
- **Interaction:** Explain error and last safe state; retry/switch provider/keep editing.
- **Exceptions:** Repeated failures, quota, disconnected provider.
- **Acceptance:** Retry uses reviewed context; no duplicated applied operations.

### Design explorations

#### 38. Exploration board

- **Purpose:** Compare distinct approaches to the same brief.
- **Visible content:** Editorial — Calm, content-focused; Data-first — Dense analytics and quick actions; Guided — Goal-oriented journey.
- **Interaction:** Create distinct directions as separate branches; compare linked briefs and revisions.
- **Exceptions:** No directions, pending generation, failed branch.
- **Acceptance:** Main stays unchanged; direction includes rationale and UX tradeoffs.

#### 39. New exploration

- **Purpose:** Define which parts can vary and which must stay fixed.
- **Visible content:** Brief — Daily finance overview; Directions — Editorial, data-first, guided; Keep fixed — Requirements and tokens; Models — Mock provider.
- **Interaction:** Define brief, variants, fixed requirements/tokens, budget; launch only after review.
- **Exceptions:** Invalid scope, incompatible provider, budget limit.
- **Acceptance:** Generated directions respect fixed constraints or report violations.

#### 40. Compare directions

- **Purpose:** Evaluate hierarchy, flow and tradeoffs side by side.
- **Visible content:** Editorial — Low cognitive load; Data-first — Fast scanning for power users; Guided — Clear next action.
- **Interaction:** Compare content hierarchy, navigation, flows and screens; annotate differences.
- **Exceptions:** Unequal screen coverage, stale revision.
- **Acceptance:** Comparison aligns same requirement/state across directions.

#### 41. Branch & merge

- **Purpose:** Choose which changes to merge into the main design.
- **Visible content:** Editorial header — From branch editorial; Data chart — From branch analytics; Guided CTA — From branch guided.
- **Interaction:** Select branch changes; resolve conflicts/dependencies and preview merge.
- **Exceptions:** Conflicting node edits, token collision.
- **Acceptance:** Merge affects exactly reviewed operations; main history preserved.

#### 42. Exploration details

- **Purpose:** Inspect rationale and linked requirements for a direction.
- **Visible content:** Selected direction — Guided; Primary benefit — Clear next action; Trade-off — Less visible transaction detail; Evidence — REQ-01, REQ-02.
- **Interaction:** Read branch rationale, requirements, pros/cons and evidence; approve or archive.
- **Exceptions:** Missing rationale, stale evidence.
- **Acceptance:** Chosen branch decision linked to current brief and revision.

### Design system

#### 43. Library overview

- **Purpose:** Browse reusable tokens and components.
- **Visible content:** Color tokens — 12; Typography styles — 8; Components — 24; Unlinked styles — 3.
- **Interaction:** Show token/component catalog and usage; open source entry.
- **Exceptions:** Empty library, missing dependencies.
- **Acceptance:** Counts derive from actual library, usage can be inspected.

#### 44. Color tokens

- **Purpose:** Edit semantic colors across light and dark themes.
- **Visible content:** Brand — #96E4C4; Canvas — #161819; Panel — #222627; Text — #F3F4F1; Muted — #A3AAA7; Danger — #DF8986.
- **Interaction:** Edit semantic color token and theme modes; check contrast impact before save.
- **Exceptions:** Invalid color, missing theme value, contrast issue.
- **Acceptance:** Change propagates to token-bound nodes, not local overrides.

#### 45. Typography tokens

- **Purpose:** Define a consistent type scale and line heights.
- **Visible content:** Display — 40 / 48; Heading — 28 / 36; Title — 20 / 28; Body — 14 / 22; Label — 12 / 18.
- **Interaction:** Edit scale, family, weight, line height, letter spacing; preview sample text.
- **Exceptions:** Missing font, invalid values.
- **Acceptance:** All bound text styles update without losing content.

#### 46. Spacing & radius

- **Purpose:** Keep rhythm, sizing and shape consistent.
- **Visible content:** Space 1 — 4; Space 2 — 8; Space 3 — 12; Space 4 — 16; Space 6 — 24; Space 8 — 32.
- **Interaction:** Edit spacing/radius tokens; inspect references and affected layouts.
- **Exceptions:** Negative invalid spacing, broken reference.
- **Acceptance:** Token updates affect only referenced properties, undo supported.

#### 47. Component library

- **Purpose:** Browse reusable patterns and their usage.
- **Visible content:** Button — Default / Hover / Disabled; Input — Default / Focus / Error; Card — Default / Selected; Tabs — Active / Inactive; Badge — Neutral / Warning; Dialog — Open / Closed.
- **Interaction:** Search/filter components; inspect source, variants and usage; insert instance.
- **Exceptions:** Empty search, inaccessible library.
- **Acceptance:** Inserted instance has source ID and respects allowed variants.

#### 48. Component variants

- **Purpose:** Inspect properties and states side by side.
- **Visible content:** Primary button — Default; Primary button — Hover; Primary button — Disabled; Secondary button — Default; Input field — Focus; Input field — Error.
- **Interaction:** Edit variant axes and state properties; validate duplicates and missing combinations.
- **Exceptions:** Invalid combination, conflict, inaccessible state.
- **Acceptance:** Variant switch preserves compatible overrides and semantics.

#### 49. Token audit & themes

- **Purpose:** Locate local overrides and theme mismatches.
- **Visible content:** Balance card — Uses semantic tokens; Header text — Local color override; Action icon — Unlinked size; Chart background — Missing dark token.
- **Interaction:** Run token audit; navigate to local overrides; propose link or exception.
- **Exceptions:** Stale results, missing token, unresolved reference.
- **Acceptance:** Fixes are tracked transactions or documented exceptions.

### Quality & validation

#### 50. Quality overview

- **Purpose:** Separate deterministic findings from subjective advice.
- **Visible content:** Layout overflow — 2 findings; Contrast — 1 finding; Coverage — 4 missing states; Consistency — 3 overrides.
- **Interaction:** Run deterministic audits for current revision; group findings by severity; separate advice.
- **Exceptions:** Not run, cancelled, stale results.
- **Acceptance:** Changing document marks relevant results stale; no invented score.

#### 51. Accessibility review

- **Purpose:** Inspect contrast, targets and semantic annotations.
- **Visible content:** Text contrast — Fail · secondary text; Button label — Pass; Touch target — Review · small icon; Focus order — Manual verification required.
- **Interaction:** Inspect contrast pair and target size; provide evidence; route to affected node.
- **Exceptions:** Unknown background, manual check required.
- **Acceptance:** Unverifiable checks labeled manual; automated results reproducible.

#### 52. Coverage matrix

- **Purpose:** Track loading, empty, error and offline states.
- **Visible content:** Overview — Ready; Insights — Partial; Goals — Missing; Authentication — Partial.
- **Interaction:** Link required screen states (default/loading/empty/error/offline) to frames; track exceptions.
- **Exceptions:** Missing/unlinked state, requirement not applicable.
- **Acceptance:** Coverage derives from valid links, not manually toggled decorative score.

#### 53. Responsive audit

- **Purpose:** Reproduce layout failures at specific widths.
- **Visible content:** 320 · overflow — 320; 390 · pass — 390; 768 · review — 768; 1440 · review — 1440.
- **Interaction:** Run responsive layout checks at configured widths; reproduce and highlight overflow.
- **Exceptions:** Missing fonts, render failure, breakpoint not applicable.
- **Acceptance:** Reported bounds and viewport are reproducible at same revision.

#### 54. Review findings & gate

- **Purpose:** Resolve blockers before export; document exceptions.
- **Visible content:** Fix contrast — Blocking; Add error state — Blocking; Review empty state — Advisory; Verify keyboard navigation — Manual.
- **Interaction:** Review blockers/advisories/manual checks; resolve or document exception; evaluate gate.
- **Exceptions:** Stale audit, unresolved blocker, unauthorized exception.
- **Acceptance:** Gate cannot silently pass unresolved blocking checks.

### MCP & integrations

#### 55. Connection center

- **Purpose:** Manage provider and tool connections with clear status.
- **Visible content:** OpenAI-compatible — Not configured; Anthropic — Not configured; Local model — Not configured; MCP server — Not connected; GitHub — Not connected; Penpot / Figma — Adapter planned.
- **Interaction:** List integrations and verified status; connect/revoke; show scope and last test.
- **Exceptions:** Not configured, expired, offline.
- **Acceptance:** No false connected indicators; revocation blocks new calls.

#### 56. Provider settings

- **Purpose:** Configure model capabilities without storing secrets in the prototype.
- **Visible content:** Provider name — Custom provider; Base URL — https://api.example.com/v1; Model — your-model; API key — Not stored; Budget limit — Not configured.
- **Interaction:** Configure provider securely; validate endpoint/model; test capability and quota.
- **Exceptions:** SSRF blocked, invalid key, unsupported tools.
- **Acceptance:** Secrets never enter document or logs; settings can be revoked.

#### 57. MCP server setup

- **Purpose:** Inspect the proposed server contract and permissions.
- **Visible content:** Transport — Streamable HTTP; Endpoint — https://example.invalid/mcp; Scope — Current project; Authentication — Required in production.
- **Interaction:** Show server URL only when live; auth, transport and scoped tool catalog; copy config.
- **Exceptions:** Server unavailable, auth missing, invalid transport.
- **Acceptance:** External client can read/propose with scoped authorization; denied writes rejected.

#### 58. MCP client setup

- **Purpose:** Discover tools and review permissions before connecting.
- **Visible content:** Server name — Design tools; Endpoint — https://example.invalid/mcp; Transport — Streamable HTTP; Permission — Read only.
- **Interaction:** Register MCP client endpoint; discover tools in isolated context; approve scope.
- **Exceptions:** Unsafe endpoint, timeout, incompatible protocol.
- **Acceptance:** Tool access denied until explicit permission; revocation enforced.

#### 59. Tool registry & logs

- **Purpose:** Inspect capabilities and mock activity records.
- **Visible content:** get_document — Read · proposed; propose_operations — Preview · proposed; apply_operations — Write · approval; export_design — Export · approval.
- **Interaction:** Search tool schema, permissions, invocation logs; inspect sanitized errors.
- **Exceptions:** No calls, denied invocation, schema mismatch.
- **Acceptance:** Logs identify revision/action/result without leaking secrets.

#### 60. Local bridge & plugins

- **Purpose:** Understand runtime requirements and trust boundaries.
- **Visible content:** Local bridge — Requires separately installed trusted process; Penpot adapter — Planned · supported subset; Figma adapter — Planned · supported subset.
- **Interaction:** Install bridge/plugin via trusted path; inspect version, permissions and compatibility.
- **Exceptions:** Missing process, origin denied, host API unsupported.
- **Acceptance:** Bridge uses authenticated local channel; unsupported conversions reported.

### Developer handoff

#### 61. Handoff overview

- **Purpose:** Package decisions, screen specs and unresolved findings.
- **Visible content:** Selected frames — 12; Mapped components — 8; Blocking findings — 2; Export format — HTML / CSS.
- **Interaction:** Select revision/frames, package specs, decisions and open findings; preview deliverables.
- **Exceptions:** Unresolved blocker, no selection, stale audit.
- **Acceptance:** Handoff references exact revision and reports unresolved limitations.

#### 62. Inspect & code

- **Purpose:** Inspect a selected node and its semantic code representation.
- **Visible content:** Component — BalanceCard; Layout — Flex column; Token — color.surface.brand; Framework — React.
- **Interaction:** Select node; inspect dimensions/layout/tokens/code mapping; copy supported snippet.
- **Exceptions:** Unsupported node, unmapped component.
- **Acceptance:** Generated snippet matches documented supported subset and is labeled otherwise.

#### 63. Component mapping

- **Purpose:** Link design components to real code with stable identifiers.
- **Visible content:** Balance card — src/BalanceCard.tsx · Proposed; Button — src/Button.tsx · Proposed; Input — Unmapped; Navigation — Unmapped.
- **Interaction:** Map stable design ID to repository path/export/props; validate source with read permission.
- **Exceptions:** Missing path, ambiguous symbol, outdated mapping.
- **Acceptance:** Mapping has commit/ref and validation status; never rewrites repository automatically.

#### 64. Export & diagnostics

- **Purpose:** Choose an output format and inspect limitations.
- **Visible content:** LayoutHero JSON — Portable document; HTML / CSS — Planned semantic export; React — Planned component export; SVG / PNG — Planned asset export.
- **Interaction:** Select format and settings; preview diagnostics; export artifact from exact revision.
- **Exceptions:** Unsupported element, conversion loss, export failure.
- **Acceptance:** Successful download matches selected format; failure never creates fake success.

#### 65. Git & delivery checklist

- **Purpose:** Review a proposed handoff without pushing real changes.
- **Visible content:** Review generated files — Required; Validate token references — Required; Run application tests — External; Approve branch — Required; Create pull request — External.
- **Interaction:** Review proposed files, target branch, tests and unresolved checks; authorize Git actions.
- **Exceptions:** Permission denied, branch conflict, tests not run.
- **Acceptance:** Only explicitly approved changes pushed; PR status verified or reported failed.

## Delivery sequence and quality gates

1. M0: evaluate renderer/engine and license compatibility; record ADR.
2. M1: implement shell, local document and core edit/undo/persistence (18–20, 22–23), first onboarding and projects.
3. M2: component/token system, responsive layout and project map.
4. M3: scoped mock provider, MCP read/propose/apply, diff and rollback; live providers only after permissions and secrets are verified.
5. M4: explorations, coverage, audit and export adapters.
6. M5: production onboarding, self-hosting, Git/host integrations, collaboration and release. Desktop/tablet follow validated web core.

Release gates: unit tests for document schema/transactions/migrations; fixture round trips; keyboard/accessibility checks and human audits; browser smoke tests at defined desktop/tablet sizes; security threat model; benchmark canvas on named hardware with real documents; no fabricated metrics. Suggested usability study: at least 5 people per target cohort initially, with tasks to create a frame, modify layout, review and reject an AI proposal, find a missing state and export. Measure completion, time, errors and confidence; iterate before claiming competitive superiority.

## Handoff rules for implementation agents

Use the prototype as visual reference and screen data as inventory. Do not copy its mock state architecture into production. Build shared semantic components, real document/command model and accessible primitives. Replace illustrative glyphs, sample data and local toasts with implemented behavior; remove catalog-only navigation. Do not wire secrets or remote tools until security requirements are met. Do not claim feature complete on visual parity alone. Track each screen acceptance criterion and record deviations.
