# Implementation backlog
60 planned work packages; dependencies are topologically ordered, not time estimates. M0–M5 alpha; M6 beta/V1; M7+ later. Existing mockups are not evidence of completion. Each task requires tests and PR evidence; acceptance below supplements shared Definition of Done.

| ID | Task | Dependencies | Acceptance | V3 views |
|---|---|---|---|---|
| M0-01 | Freeze requirements and reference decisions | — | Map V3 to V3.1, verify all screen IDs and prioritize alpha; record deviations. | — |
| M0-02 | License and candidate engine audit | M0-01 | Pin revisions, licenses and dependency inventory; reject incompatible candidate. | — |
| M0-03 | Engine fixture spike and benchmarks | M0-02 | Same 500-node fixture renders, hit-tests, edits, round-trips and compares browser/headless output; report failures. | — |
| M0-04 | Engine/framework ADR and fallback | M0-03 | Record measured score and chosen stack, tradeoffs and fallback; maintainer reviews. | — |
| M1-01 | Monorepo and reproducible CI | M0-04 | Lockfile, lint/typecheck/test/build, docs and CI pass from clean checkout. | — |
| M1-02 | Document v1 schema, validation, fixtures | M1-01 | Reject cycles, missing refs, invalid dimensions; versioned serialization and migration fixture. | — |
| M1-03 | Atomic commands and revision history | M1-02 | Batch atomicity, undo/redo, conflict, idempotency and fuzz tests pass. | — |
| M1-04 | Renderer/layout adapter and headless rendering | M1-03 | Render same fixture in browser and headless with documented tolerances. | — |
| M1-05 | Cloud Studio shell and base component stories | M1-01 | Five-stage shell, theme, accessible controls, responsive drawers, screenshot states; no fake routes. | — |
| M1-06 | Local storage and recovery | M1-03 | Save/reopen/export recovery on simulated error, quota and two-tab conflict. [RS01 autosave-boundary evidence](evidence/RS01/README.md); [RS02 operation-journal replay/corrupt-tail evidence](evidence/RS02/README.md); [RS06 two-tab stale-copy evidence](evidence/RS06/README.md); [RS12 quota/recovery/retry evidence](evidence/RS12/README.md). | — |
| M1-07 | Projects and local onboarding | M1-05, M1-06 | Create blank project offline, skip AI, recent/open/rename/delete with recovery. | 1, 2, 3, 4, 7, 8, 10, 11 |
| M1-08 | Canvas, viewport and selection | M1-04, M1-05 | Pan/zoom, create frame, selection handles, fit and keyboard accessible tree. | 18 |
| M1-09 | Layers, text, shapes and inspector | M1-08, M1-03 | Create/edit/reorder/lock/hide text, frames, rect/ellipse, undo and keyboard alternatives; advanced pen deferred. | 19, 22, 23 |
| M1-10 | Commands, history and shortcuts | M1-09, M1-06 | Undo/redo/history restoration as new revision; command search and editor focus. [Local RS03 restart-undo evidence](evidence/RS03/README.md); [local RS04 named-point branch/copy evidence](evidence/RS04/README.md). | 28, 29 |
| M1-11 | SDK/CLI local vertical slice | M1-04, M1-06 | CLI init/inspect/apply dry-run/render, JSON output, no account, root isolation. | — |
| M1-12 | Core workflow gate | M1-07, M1-10, M1-11 | End-to-end new/edit/save/reopen/undo and headless render with CI evidence. [Local evidence; K11/CI gate still open](evidence/M1-12/README.md), [local phase-4 page create/rename/switch Chromium evidence](evidence/M1-12/phase4/README.md). [Local RS03 Chromium restart evidence](evidence/RS03/README.md), [local RS04 named-point branch/copy evidence](evidence/RS04/README.md) and [local RS06 Chromium two-tab conflict evidence](evidence/RS06/README.md); these do not close M1-12. | — |
| M2-01 | Auto layout and sizing | M1-12 | Nested rows/columns, padding/gap, fixed/fill/hug; deterministic at widths and undo. | 20 |
| M2-02 | Assets and safe import/export archive | M1-12 | Asset hash, sanitized SVG, PNG/JPEG, package round trip, import diagnostics. | 6, 25 |
| M2-03 | Token schema, alias and themes | M1-12 | Typed token aliases and cycle rejection, light/dark artwork themes separate from chrome. | 43, 44, 45, 46 |
| M2-04 | Components, instances, variants | M2-01, M2-03 | Instance propagation, controlled overrides and variants tested. | 24, 47, 48 |
| M2-05 | Responsive preview and templates | M2-01, M2-02, M2-04 | Preview widths and documented starter projects; no changes to base on preview. | 9, 21 |
| M2-06 | Layout and library gate | M2-05 | Fixture round-trip and visual comparisons, library stories and keyboard tests. | — |
| M3-01 | Provider interface, mock and capabilities | M2-06 | Deterministic mock and normalized streaming, cancel, schema, errors. | — |
| M3-02 | Secret storage and endpoint security | M3-01 | No keys in docs/logs; scoped encrypted/OS storage, endpoint checks, revoke. | — |
| M3-03 | Live adapters and provider configuration | M3-02 | One native and independent compatible endpoint verified; skip/offline and connection test. | 5, 56 |
| M3-04 | AI task runner and context composer | M3-01, M1-03 | Scoped context, budget, progress, cancel/error/retry without mutation. | 30, 31, 32, 36, 37 |
| M3-05 | Proposal diff and approved operations | M3-04 | Isolated render diff, dependency-safe apply/reject, stale conflict and undo. | 33, 34 |
| M3-06 | Permissions and audit | M3-02, M3-05 | Per-tool and project scopes, one-use approval, revocation and tests. | 35 |
| M3-07 | MCP server stdio and remote transport | M3-06, M1-11 | External client discovers read/propose/apply/render tools; scope and auth tests. | 57 |
| M3-08 | MCP client and connection registry | M3-06 | Discover tools, scoped permissions, untrusted output and SSRF controls. | 55, 58, 59 |
| M3-09 | AI and MCP vertical slice gate | M3-03, M3-07, M3-08 | External agent creates a proposal, user applies and undoes; all denied operations fail safely. | — |
| M4-01 | Deterministic quality rules | M2-06 | Overflow, token validity, contrast and widths with evidence/revision and rule ID. | 49, 50, 51, 53, 54 |
| M4-02 | HTML/CSS and React exporters | M2-06, M1-11 | Semantic output, tokens, supported subset and warnings; fixture build/visual comparison. | 62, 64 |
| M4-03 | Handoff package | M4-01, M4-02 | Export report, metadata, diagnostics, unresolved findings; local download only. | 61 |
| M4-04 | Figma/Penpot adapter feasibility | M2-06 | Host APIs, license, version, supported mapping and fixture spike; no full compatibility claims. | — |
| M4-05 | Local developer CLI audit/export | M4-01, M4-02 | CLI audit/export use same rules and artifact semantics, documented exit codes. | — |
| M4-06 | Delivery gate | M4-03, M4-05, M4-04, M3-09 | Local and agent workflow exports actual files; diagnostics and failure tests. | — |
| M5-01 | Production states and visual QA | M4-06 | All alpha screen state refs rendered and reviewed at target widths, dark and focus; unresolved gaps recorded. | — |
| M5-02 | Optional self-host packaging and storage | M4-06 | Docker install/health, config, backup/restore and offline behavior documented/tested; no mandatory hosting. | — |
| M5-03 | Security and privacy release audit | M5-02, M3-09 | Threat model tests, SBOM/license, secret handling, scope, parser limits and blocking issues closed. | — |
| M5-04 | Browser, performance, accessibility and UX tests | M5-01, M5-03 | Browser matrix, actual benchmarks, manual keyboard/AT audit and cohort study; report limitations. | — |
| M5-05 | Alpha release checklist and contributor docs | M5-04 | Clean install by independent tester, release notes and demo verified; maintainer authorizes tag. | — |
| M6-01 | Structured brief, audience and requirements | M5-05 | Stable requirement IDs, approved decisions, traceability and editable brief. | 12, 13, 16, 17 |
| M6-02 | Product Map and screen inventory | M6-01 | Map links actual frames, missing screen actions and state inventory. | 14, 15 |
| M6-03 | Coverage matrix and quality gate expansion | M6-02, M4-01 | State requirements linked to evidence; stale findings and exception reason. | 52 |
| M6-04 | Branches and exploration comparison | M6-02, M3-05 | Immutable base, independent alternatives, compare and merge conflict resolution. | 38, 39, 40, 41, 42 |
| M6-05 | Prototype interactions and presentation | M6-02 | Flow links, preview, back/reset and unsupported interaction diagnostics. | 26, 27 |
| M6-06 | Code component mapping and Git handoff | M4-06, M6-01 | Map stable IDs to verified components; diff/target approval before PR; no overwrite. | 63, 65 |
| M6-07 | Host plugins and local bridge | M4-04, M3-08, M5-03 | Documented supported host subset, permission and round-trip tests; bridge authenticated. | 60 |
| M6-08 | Collaboration ADR and hosted auth | M5-05 | Conflict/CRDT design reviewed, tenant roles and invite flow tested. | — |
| M6-09 | Presence, comments, concurrent edits | M6-08 | Concurrent edit/recovery tests, role isolation and comment lifecycle. | — |
| M6-10 | Advanced vector and editor precision | M5-05 | Path editing, boolean ops if supported, alignment/snapping/precision test suite. | — |
| M6-11 | AI design intelligence and benchmark | M6-03, M6-04 | High-level design tasks, blind evaluation baseline and published reproducible results. | — |
| M6-12 | Beta/V1 gate | M6-05, M6-06, M6-07, M6-09, M6-10, M6-11 | 65 routes plus additional supported surfaces reviewed, verified interoperability and quality, maintainer release approval. | — |
| M7-01 | Desktop packaging and OS integrations | M5-05, M6-07 | macOS/Windows/Linux target matrix, offline files, keychain, bridge and signing decisions. | — |
| M7-02 | Desktop release and update gate | M7-01 | Install/update/rollback and file migration tested; no app store claims. | — |
| M8-01 | Tablet/phone viewer, review and approval | M6-12 | Touch navigation, offline cache, accessible review, no uncontrolled approval. | — |
| M8-02 | Tablet precision editing and mobile simple edits | M8-01, M7-02 | Touch/pen gesture and recovery tests; platform-specific limitations. | — |
| M9-01 | Extension SDK and ecosystem | M6-12 | Sandboxed sample extension, API versioning, permissions and distribution rules. | — |
| M9-02 | Website adaptation and implementation verification | M9-01, M6-11 | Authorized synthetic site fixture; DOM/style extraction and visual comparison; private adapters separate. | — |
