# Competitive intelligence — current public evidence, 2026-12-16

Scope: direct editable design systems (five), AI design creation (three), implementation and publishing (four). Evidence is vendor documentation or official announcements; it establishes advertised capability, not actual quality, latency, market share, license conformance or feature availability on every plan. Recheck exact versions, plan/region, build, license and availability before testing. No competitor UI, components, proprietary formats, or assets are copied. Source IDs support the matrix and backlog.

## Direct competitors (test first)

| Rival | Confirmed/documented strengths | Where to test differentiation (hypotheses, NOT claims of missing features) | Priority |
|---|---|---|---|
| OpenPencil | [S01–S03] editable vector/layout systems, provider choices, visual checks with undo, 100+ MCP tools, CLI without app, .fig/.pen, cloud collaboration, self-host, MIT download | Compare same editable fixture and equal agent task. Time to recover stale patch, cross-screen requirement traceability, native executable cold start/latency/RSS, clean export gate. Don't just count tools. | P0 |
| pen.dev (formerly Pencil) | [S04–S06] .pen JSON in repo, canvas desktop/IDE, code↔design, kits, MCP writes, headless CLI, custom provider; official install currently specifies Node for CLI | Measure first-run local friction, unapproved writes, branch conflicts with stable identity, existing components preserved and accepted code diff; independent native executable (no Node/Chromium required for core). Open format != open-source application; license status unverified. | P0 |
| Penpot | [S07–S10] MPL-2.0 repo, self-host cloud, CSS grid/flex, tokens, MCP read/write. 2.20 announced WebGL default for new accounts, multi-file agent operations and token API. Roadmap lists a standalone headless client as coming soon, not generally absent from all workflows. | Local no-server create/edit/save/headless workflow vs self-host setup, protected multi-file changes, graph coverage, equivalent grid/flex export and team admin cost. Include actual current release and equivalent setup. | P0 |
| Figma | [S11–S14] Design and Make, Dev Mode, Code Connect, remote MCP writes to editable nodes and UI capture from code. Remote write availability/seat conditions apply; desktop MCP not equivalent. | Compare component/variable fidelity, interactive flows, real responsive exports and full task acceptance with comparable users; local ownership and BYOK are positioning, not a blanket absence claim. Do not attempt complete Figma parity. | P0 baseline craft |
| Sketch | [S15–S16] native macOS design/editor, collaboration/handoff, local MCP (Mac host required in current documented roadmap) | On Apple Silicon benchmark interaction p95, crisp typography, pointer precision, keyboard and native accessibility. Measure independent CLI and cross-platform consistency; no claim that Rust alone beats Sketch. | P1 craft |

## AI design rivals

| Rival | Evidence | Differentiation hypothesis / test |
|---|---|---|
| Google Stitch | [S17–S18] AI canvas, project-context agent, parallel exploration, clickable prototypes, open DESIGN.md. | Use same user brief & time ceiling; compare meaningful alternatives, connected states, accessible design system changes, traceable requirements and portable editable source. Model locked to vendor when unavoidable, label product comparison only. |
| Claude Design | [S19] AI design/prototypes, iterative exploration, organization sharing, HTML/files and Claude Code handoff. | Compare accepted multi-screen outcome, editable semantics, reproducibility, independent providers, patch review, build proof; no assumptions about its underlying engine. |
| UX Pilot | [S20] wireframes/high fidelity, full user flows, Figma/code exports, Studio. | Compare requirement-state traceability, flow correctness, component propagation and manual corrections. Whole-flow generation itself is not a moat. |

## Adjacent implementation/publishing (do not confuse with vector editor)

| Rival | Evidence | Test or boundary |
|---|---|---|
| Builder.io Fusion | [S21] codebase and Figma context, component reuse, Git workflow, visual/code editing. | Existing React library preservation and scoped PR with test/diff, semantic rather than absolute-position export. |
| v0 | [S22] visual editing of running app, code, GitHub and full-stack/deployment workflows. | Compare handoff acceptance for bounded front-end implementation. Backend and production deployment are explicitly outside V1. |
| Lovable | [S23] preview editing, Git sync, app creation. | Compare requirement coverage, reproducibility and exact repo changes. No claim LayoutHero builds/deploys complete backends. |
| Framer | [S24] design AI, CMS, managed hosting, SEO, analytics and publishing. | Website design quality and accessible semantic export; do not promise publishing feature parity. |

Watch list: Relume (sitemap, wireframe and style-guide workflows) [S25], plus any emerging open-native engine and agent-enabled design tool surfaced by quarterly review. Not enough to declare a measured capability gap without using it.

## Commercial evidence and implications
- OpenPencil official Cloud describes optional hosted or self-host service, free tier with 300 MB, paid storage/editors/AI credits, and free MIT downloadable editor [S02–S03]. This competes directly with a free local product + paid workspace.
- Penpot self-host Professional is advertised free, with team/file limits removed; Enterprise listed $25/member/month in USD capture [S10]. Managed plans and governance/support add value. Verify billing cadence and actual terms rather than assuming equal seats/features.
- Figma pricing observed USD Professional Full $16/mo, Dev $12/mo and Collab $3/mo in the displayed annual/monthly selector context; AI credits and add-ons and other tiers apply [S14]. Reconfirm annual vs monthly before any price comparison; not an apples-to-apples total.
- Sketch lists design subscriptions and a Mac license option, shared workspaces and handoff [S16]. Distinguish the desktop license from hosted services.
- AI builders generally couple generation, editing and/or hosting; no exact price comparisons inferred from feature pages. Benchmark usage-based cost for equal accepted result, not nominal tokens/credits.

Implication: maintain local AGPL-3.0-only core + optional cloud/convenience/governance. A cheaper editor is not enough; monetize hosted collaboration, reproducible agent jobs and managed quality/governance. See BUSINESS-GROWTH.md.

## Evidence register (first-party unless stated)
Date captured: 2026-12-16. Source pages may change; pin version at time of executable test.

| ID | Source | What it substantiates |
|---|---|---|
| S01 | https://openpencil.dev/overview/features ; https://openpencil.dev/developers/ | MCP/CLI, design features, AI operations and undo |
| S02 | https://openpencil.dev/cloud/ | Optional cloud/self-host, collaborative editing, plans |
| S03 | https://openpencil.dev/download | Download and MIT statement |
| S04 | https://www.pencil.dev/ ; https://docs.pencil.dev/ | Rename to pen.dev, IDE/desktop, open format and MCP |
| S05 | https://docs.pencil.dev/design-and-code/design-to-code ; https://docs.pencil.dev/core-concepts/pen-files | Code mapping and file semantics |
| S06 | https://docs.pencil.dev/getting-started/installation ; https://docs.pencil.dev/for-developers/pen-cli ; https://docs.pencil.dev/getting-started/ai-integration | CLI setup, agent endpoints |
| S07 | https://github.com/penpot/penpot ; https://penpot.app/code | MPL-2.0 repo, CSS grid/flex, inspect |
| S08 | https://help.penpot.app/mcp/ ; https://penpot.app/release-notes/2-20-harder-better-faster-stronger | MCP, announced multi-file, tokens API, WebGL |
| S09 | https://penpot.app/roadmap | Available vs planned MCP/headless work |
| S10 | https://penpot.app/pricing/self-host ; https://help.penpot.app/user-guide/account-teams/enterprise-plan/ | Self-host/free and enterprise governance |
| S11 | https://developers.figma.com/docs/figma-mcp-server/ ; https://developers.figma.com/docs/figma-mcp-server/write-to-canvas/ ; https://developers.figma.com/docs/figma-mcp-server/code-to-canvas/ | Remote MCP write and code capture, requirements |
| S12 | https://developers.figma.com/docs/figma-mcp-server/local-server-installation/ | Local server feature limitations |
| S13 | https://developers.figma.com/docs/code-connect/ ; https://help.figma.com/hc/en-us/articles/15023124644247-Guide-to-Dev-Mode-in-Figma | Component mapping and developer handoff |
| S14 | https://www.figma.com/pricing/ ; https://www.figma.com/pricing-faq/ | Suite and seat/AI pricing model |
| S15 | https://www.sketch.com/design/ ; https://www.sketch.com/docs/mcp-server/ ; https://www.sketch.com/roadmap/ | Native design, local MCP and scope |
| S16 | https://www.sketch.com/pricing/ ; https://www.sketch.com/collaborate/ ; https://www.sketch.com/license/ | Subscription/license, collaboration and handoff |
| S17 | https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-ai-ui-design/ | AI canvas, prototypes, design agent |
| S18 | https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-design-md/ | Open DESIGN.md |
| S19 | https://www.anthropic.com/news/claude-design-anthropic-labs | Anthropic Labs design launch, prototype/code handoff |
| S20 | https://uxpilot.ai/features | Flows, wireframes, export and Studio |
| S21 | https://site.builder.io/fusion ; https://www.builder.io/workflows/figma-ai | Existing codebase/design components, source generation |
| S22 | https://v0.app/docs/design-mode ; https://v0.app/docs/quickstart ; https://v0.app/docs/faqs | Live preview edit, app and Git integration |
| S23 | https://docs.lovable.dev/integrations/github ; https://docs.lovable.dev/features/preview-toolbar | Git sync, preview editing |
| S24 | https://www.framer.com/solutions/ai-website-builder/ ; https://www.framer.com/solutions/ai-designer/ | Design, publish/hosting/CMS/SEO |
| S25 | https://resources.relume.io/ | Sitemap, wireframe, style-guide guides |

## Refresh procedure
C0-01 records tested version, install date, plan, OS, allowed export paths, source access date, observed screenshots/data only from synthetic own briefs. Mark each tested function as pass / partial / fail / unavailable / not-tested. Distinguish doc-available from hands-on; retain false-positive/negative corrections. Refresh P0 on each milestone and pricing before launch. Do not use downloads or GitHub stars as substitute for retention or market share.

## Matrix legend
See capability-matrix.csv. D = first-party documented capability within the row's meaning, Q = scope-qualified or adjacent capability (e.g. open format is not open-source editor, remote MCP differs from local, planned feature is not shipped, an AI canvas is not a professional vector editor), U = unknown/not assessed, never "absent". Each D/Q has evidence register IDs. LayoutHero target column is planned, not current product status; applicable task and metric provide traceability. This is not a numerical rating and is not a substitute for hands-on tests.
