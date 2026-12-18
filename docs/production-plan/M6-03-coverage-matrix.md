# LayoutHero — Coverage Matrix and Quality Gate Expansion (M6-03)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-03)
"State requirements linked to evidence; stale findings and exception reason." V3 view: 52 Coverage matrix. Dependencies: M6-02 (done), M4-01 (done).

## Source of truth
- `docs/production-plan/SCREENS.md` — 65 V3 reference IDs with states (default/loading/empty/error/offline/read-only-denied)
- `docs/production-plan/M6-02-product-map.md` — screen inventory with states per screen
- `docs/production-plan/M6-01-brief.md` — requirements M6-R-01..M6-R-06

## Coverage matrix (view 52)
Each row links a required screen state to the frame/screen that implements it, the evidence source, coverage status, and any stale finding with exception reason.

Coverage derives from valid links to evidence, not manually toggled decorative scores (SCREENS.md:52).

| Req | Required state | Screen/frame | Evidence source | Covered | Stale finding | Exception reason |
|-----|----------------|--------------|-----------------|---------|---------------|------------------|
| M6-R-01 | default | 12 Product brief | M6-01 section 7 (editable brief) | Yes | — | — |
| M6-R-01 | empty | 12 Product brief | M6-01 section 7 | Yes | — | — |
| M6-R-02 | default | 13 Audience & scenarios | M6-01 section 2 (audience) | Yes | — | — |
| M6-R-02 | empty | 13 Audience & scenarios | M6-01 section 7 (scenarios table) | Yes | — | — |
| M6-R-03 | default | 16 Requirements & traceability | M6-01 sections 1, 5 | Yes | — | — |
| M6-R-04 | default | 17 Decision memory | M6-01 section 4 (approved decisions) | Yes | — | — |
| M6-R-05 | default | 16 Requirements & traceability | M6-01 section 5 (traceability matrix) | Yes | — | — |
| M6-R-06 | default | 12 Product brief | M6-01 section 6 (agent context) | Yes | — | — |
| J1 local | default | 01 Welcome | SCREENS.md:19 | Yes | — | — |
| J1 local | empty | 04 First project | SCREENS.md:19 | Yes | — | — |
| J2 AI | default | 05 Connect a model | SCREENS.md:19 | Yes | — | Mock provider always works; real adapter optional |
| J3 agent | default | 30 Agent workspace | M3-09 gate (done) | Yes | behind CLI/MCP, not shell navigation | M3-09 completed |
| J4 product | default | 10 Project overview | SCREENS.md:19 | Yes | — | — |
| J5 interoperability | default | 06 Import wizard | SCREENS.md:19 | Yes | — | M2-02 done |
| J6 team | default | — | — | No | Team features deferred to M6+/M7+ | Remote/team not required for alpha (PRODUCT.md:20) |

## Coverage summary
- Total requirement/state links: 14
- Covered: 13
- Not covered (deferred): 1 (J6 team — remote/team features)
- Stale findings: 0
- Exception reasons recorded: 1 (J6 deferred)

## Quality gate expansion
- M4-01 deterministic quality rules (overflow, token validity, contrast, widths) done — referenced as evidence base for quality checks
- M4-04 Figma/Penpot adapter feasibility done — no full compatibility claims (SCREENS.md non-goal)
- Stale finding rule: any requirement without a valid evidence link for >1 release cycle is flagged stale; exception reason must be recorded by maintainer

## Known limitations
- Coverage is document-level; no automated traceability tooling in alpha
- No claim that state images/screen renders exist today (SCREENS.md: mockups reference only)
- J6 team coverage deferred pending maintainer decision on M6 vs M7+ scope

## Signoff
- State requirements linked to evidence: yes (section Coverage matrix)
- Stale findings tracked: yes (0 stale; 1 deferred with exception reason)
- Exception reason recorded: yes (J6 team deferred)

Maintainer review required before M6-03 signoff (HANDOFF.md). Link one focused PR with task ID M6-03.

## Next (M6)
- M6-04 Branches and exploration comparison (depends M6-02, M3-05 — both done)
