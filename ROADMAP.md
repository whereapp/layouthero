# LayoutHero roadmap

Canonical execution plan: [Production Master Plan](docs/production-plan/README.md), [backlog](docs/production-plan/BACKLOG.md). All milestones planned; no promised delivery dates.

| Milestone | Scope | Gate |
|---|---|---|
| M0 | Engine audit and ADR | Reproducible candidate spike and license review |
| M1 | Local web editor, schema/commands, SDK/CLI | Edit/save/reopen/undo and headless render |
| M2 | Auto layout, assets, tokens, components | Deterministic fixtures and round-trip |
| M3 | AI and MCP | Scoped real and mock provider, external agent preview/apply/undo |
| M4 | Quality, code export, host adapter spikes | Actual artifacts and diagnostics |
| M5 | Public alpha | Clean install, security, usability, CI, release gates |
| M6 | Beta/V1 | Product map, exploration, coverage, collaboration, verified adapters and handoff |
| M7 | Desktop | Native packaging, offline and OS integration tests |
| M8 | Tablet and mobile | Viewer/review, then touch and simple editing |
| M9 | Extensions | Sandbox/SDK, optional website adaptation |

Scope boundaries and gates: see production plan. RS01 autosave timing and stale completion have local fake-clock evidence at [RS01 evidence](docs/production-plan/evidence/RS01/README.md). M1-12 has local technical evidence at [M1-12 evidence](docs/production-plan/evidence/M1-12/README.md), including [phase-4 page create/rename/switch Chromium evidence](docs/production-plan/evidence/M1-12/phase4/README.md); its K11 cohort or maintainer-waiver gate remains open. RS03 persistent undo/redo across restart has separate local Chromium evidence at [RS03 evidence](docs/production-plan/evidence/RS03/README.md), and RS04 named points/branch copy has local Chromium evidence at [RS04 evidence](docs/production-plan/evidence/RS04/README.md); RS02 operation journal/replay and corrupt-tail isolation has local test evidence at [RS02 evidence](docs/production-plan/evidence/RS02/README.md), RS06 two-tab stale-copy/conflict comparison has local Chromium evidence at [RS06 evidence](docs/production-plan/evidence/RS06/README.md), and RS12 quota/recovery/retry has local Chromium evidence at [RS12 evidence](docs/production-plan/evidence/RS12/README.md). None of these closes M1-12. No full proprietary file-format compatibility claims, paid AI requirement or early marketplace. Deliver vertical slices first. Release requires maintainer authorization.
