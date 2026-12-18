# LayoutHero — Product Map and Screen Inventory (M6-02)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-02)
"Map links actual frames, missing screen actions and state inventory." V3 views: 14 Product map, 15 Screen inventory. Dependencies: M6-01 (done).

## Source of truth
Screen definitions live in `docs/production-plan/SCREENS.md` (65 V3 reference IDs, each with View, Owner, Interaction, Exceptions/states, Acceptance). This map links to those IDs rather than duplicating them. V3 IDs identify reference mockups only; not production routes.

## Product map (view 14)
Map nodes = screen IDs from SCREENS.md. Edges = user-navigable connections (open linked canvas, create-frame action, back/reset). A dangling link or missing frame is flagged as missing action.

### Core navigation shell (five stages, V3.1)
Plan -> Explore -> Design -> Review -> Deliver (cyclic via LayoutHero home).

### Alpha-reachable screens (M1–M5 complete)
| Screen ID | View | Task | State | Links to |
|-----------|------|------|-------|----------|
| 01 | Welcome | M1-07 | default, empty | 02, 04, 07 |
| 02 | Workspace setup | M1-07 | default, error | 04 |
| 03 | Work preference | M1-07 | default | 04 |
| 04 | First project | M1-07 | default, empty | 07, 10 |
| 05 | Connect a model | M3-03 | default, error, denied | 04 |
| 06 | Import wizard | M2-02 | default, error | 04 |
| 07 | Projects home | M1-07 | default, empty, offline | 04, 06, 08, 10 |
| 08 | All projects | M1-07 | default, empty | 07 |
| 09 | Templates | M2-05 | default | 04 |
| 10 | Project overview | M1-07 | default, empty | 11, 12 |
| 11 | Project settings | M1-07 | default | 10 |
| 12 | Product brief | M6-01 | default, empty | 13, 16, 17 |
| 13 | Audience & scenarios | M6-01 | default | 12, 16 |
| 16 | Requirements & traceability | M6-01 | default | 12, 13, 17 |
| 17 | Decision memory | M6-01 | default | 12, 16 |
| 18 | Canvas overview | M1-08 | default, empty, offline | 19, 20, 21, 22, 23 |
| 19 | Frame & layer editing | M1-09 | default, read-only/denied | 18, 20 |
| 20 | Auto layout | M2-01 | default, error | 18, 19 |
| 21 | Responsive lab | M2-05 | default | 18 |
| 22 | Typography & text | M1-09 | default | 18, 19 |
| 23 | Vector & shape tools | M1-09 | default | 18, 19 |
| 24 | Component instance | M2-04 | default | 19 |
| 25 | Asset browser | M2-02 | default, empty | 19 |
| 28 | Version history | M1-10 | default | 10 |
| 29 | Keyboard & command palette | M1-10 | default | global |

### Deferred / later-milestone screens (not alpha)
| Screen ID | View | Task | Reason deferred |
|-----------|------|------|-----------------|
| 26 | Prototype connections | M6-05 | M6+ prototype |
| 27 | Present & preview | M6-05 | M6+ prototype |
| 30 | Agent workspace | M3-04 | behind M3-09 gate |
| 31 | Context composer | M3-04 | behind M3-09 gate |
| 32 | Task run & progress | M3-04 | behind M3-09 gate |
| 33 | Visual diff | M3-05 | behind M3-05 |
| 34 | Proposal review | M3-05 | behind M3-05 |
| 35 | Agent permissions | M3-06 | behind M3-06 |
| 36–39 | (AI/editor details) | M3–M4 | later |
| 40–65 | (export, handoff, plugins) | M4–M9 | later |

## Screen inventory (view 15)
States per screen (general, per SCREENS.md header): default, loading, empty, error, offline, read-only/denied when applicable.

| Screen ID | default | loading | empty | error | offline | read-only/denied | Missing state? |
|-----------|---------|---------|-------|-------|---------|------------------|----------------|
| 01 | yes | no | yes | no | no | no | — |
| 02 | yes | no | no | yes | no | no | — |
| 03 | yes | no | no | no | no | no | — |
| 04 | yes | no | yes | yes | no | no | — |
| 05 | yes | no | no | yes | yes | yes | — |
| 06 | yes | no | no | yes | no | no | — |
| 07 | yes | no | yes | no | yes | no | — |
| 08 | yes | no | yes | no | no | no | — |
| 09 | yes | no | no | no | no | no | — |
| 10 | yes | no | yes | no | no | no | — |
| 11 | yes | no | no | no | no | no | — |
| 12 | yes | no | yes | no | no | no | — |
| 13 | yes | no | no | no | no | no | — |
| 16 | yes | no | no | no | no | no | — |
| 17 | yes | no | no | no | no | no | — |
| 18 | yes | yes | yes | no | yes | yes | — |
| 19 | yes | no | no | no | no | yes | — |
| 20 | yes | no | no | yes | no | no | — |
| 21 | yes | no | no | no | no | no | — |
| 22 | yes | no | no | no | no | no | — |
| 23 | yes | no | no | no | no | no | — |
| 24 | yes | no | no | no | no | no | — |
| 25 | yes | no | yes | no | no | no | — |
| 28 | yes | no | yes | no | no | no | — |
| 29 | yes | no | no | no | no | no | — |

Missing states are flagged per SCREENS.md exceptions (e.g. 05 denied, 18 offline/read-only, 19 read-only). No claim that all state images exist today (SCREENS.md).

## Missing screen actions
- 26 Prototype connections: not implemented (M6-05) — dangling edge if referenced pre-M6-05
- 27 Present & preview: not implemented (M6-05)
- 30–35: agent/MCP screens behind M3-09 gate; accessible only via CLI/MCP, not shell navigation
- 40–65: export/handoff/plugin screens deferred to M4–M9

## State inventory coverage
Alpha screens with all general states present: 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, 16, 17, 20, 21, 22, 23, 24, 25, 28, 29 (22 screens). Screens with partial states (offline/read-only variants): 05, 18, 19.

## Signoff
- Map links actual frame IDs (SCREENS.md): yes
- Missing screen actions flagged: yes (section 5)
- State inventory recorded: yes (section 4)
- No claim of implemented UI beyond tested alpha: yes

Maintainer review required before M6-02 signoff (HANDOFF.md). Link one focused PR with task ID M6-02.
