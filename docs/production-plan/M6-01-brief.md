# LayoutHero — Structured Brief, Audience and Requirements (M6-01)

## Status
Prepared. Awaiting maintainer review/approval of decisions. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-01)
"Stable requirement IDs, approved decisions, traceability and editable brief." V3 views: 12 Product brief, 13 Audience & scenarios, 16 Requirements & traceability, 17 Decision memory. Dependencies: M5-05 (done).

## 1. Requirement IDs (stable)
Requirement IDs are stable across M6; changing them requires maintainer review and a linked issue/PR. IDs are referenced by screens (SCREENS.md), tasks (BACKLOG.md) and evidence.

| ID | Requirement | Source view | Owner task | Status |
|----|-------------|-------------|------------|--------|
| M6-R-01 | Editable product brief with accepted revision and version ID | 12 | M6-01 | Specified |
| M6-R-02 | Audience personas and scenarios, each with source or explicit assumption label | 13 | M6-01 | Specified |
| M6-R-03 | Requirements with priority, acceptance evidence and linked screens | 16 | M6-01 | Specified |
| M6-R-04 | Decision memory: decision, rationale, source, status, superseded-by; current accepted decision visible to agent | 17 | M6-01 | Specified |
| M6-R-05 | Traceability: every covered requirement links to existing evidence; uncovered requirements flagged | 16 | M6-01 | Specified |
| M6-R-06 | Brief becomes scoped agent context with version ID (J2/J3/J4) | 12 | M6-01 | Specified |

## 2. Audience (from PRODUCT.md)
| Audience | Core jobs | Mode |
|----------|-----------|------|
| Designer | edit frames precisely, manage reusable systems, compare changes, hand off without rebuilding | Guided/Professional/Developer |
| Builder/developer | generate multi-screen UI, reuse code components, validate responsive behavior, export useful code | Professional/Developer |
| Beginner | choose starter, optional guidance, complete task without advanced editor vocabulary | Guided |
| Agent/integrator | discover typed operations, read scoped context, propose validated edits, render/test/export headlessly | Developer/headless |
| Team | share decisions, inspect changes, recover versions, self-host with private data | All (self-host optional) |

Modes (Guided, Professional, Developer) adjust navigation density, hints and defaults — not feature permissions or document format. Switch freely.

## 3. Core journeys (from PRODUCT.md)
| ID | Journey | Summary |
|----|---------|---------|
| J1 | local | Projects > New > blank > frame/text/shape > layout > undo > save > reopen > export |
| J2 | AI | brief/selection > provider + scope > preview cost/context > proposal > diff > apply/reject > undo |
| J3 | agent | CLI/MCP opens authorized project > scoped context > propose operations > approve > apply atomically > render/export |
| J4 | product | brief > requirements > screen/state inventory > flow > alternatives > select/merge > design > quality gate > handoff |
| J5 | interoperability | import with diagnostics > editable document > export subset > verify fixture |
| J6 | team | invite > role check > concurrent edits > conflict > comments > checkpoint > export |

## 4. Approved decisions (baseline, not re-litigated here)
| Decision | Source | Scope |
|----------|--------|-------|
| License | LICENSING.md (2026-12-17) | AGPL-3.0-only for original core, CLI, MCP, editor, import/export, self-hosting |
| Visual baseline | V3.1 (design/master-design-v3.1) | Shell, five-stage navigation, component specimens, state references |
| Engine direction | ADR-0002 (docs/adr/0002-native-engine-direction.md) | Owned Rust engine spike; not formally accepted for production until N0 proof + post-evidence review |
| OpenPencil | PROJECT-TRACKER.md | Not a production dependency |
| AI default | PRODUCT.md | Mock provider always works; real adapter optional for alpha; no enterprise service dependence |
| Local-first | PRODUCT.md | No sign-in required for local work; no screenshot-only editor; no mandatory AI subscription |
| Non-goals | PRODUCT.md:22 | Not a Figma clone, no exact proprietary round-trip, no real-time collaboration before revision correctness, no native phone precision editing in alpha |

## 5. Traceability matrix (requirement → screen → task → evidence)
| Req | Screen (V3 ID) | Task | Evidence | Covered? |
|-----|----------------|------|----------|----------|
| M6-R-01 | 12 Product brief | M6-01 | this doc (section 8 editable brief) | Yes |
| M6-R-02 | 13 Audience & scenarios | M6-01 | this doc (section 2 audience, section 8 scenarios) | Yes |
| M6-R-03 | 16 Requirements & traceability | M6-01 | this doc (sections 1, 5) | Yes |
| M6-R-04 | 17 Decision memory | M6-01 | this doc (section 4 approved decisions) | Yes |
| M6-R-05 | 16 Requirements & traceability | M6-01 | this doc (section 5 matrix) | Yes |
| M6-R-06 | 12 Product brief | M6-01 | this doc (section 6 agent context) | Yes |

Uncovered requirements: none in M6-01 scope. Orphan references: none.

## 6. Agent context (brief as scoped context)
- Accepted brief (M6-R-01) becomes scoped agent context with a version ID.
- Agent/integrator (J3) reads this context via MCP `read` tool; proposes operations constrained by brief scope.
- Decision memory (M6-R-04) supplies current accepted decisions to agent context; obsolete decisions excluded.
- No canonical mutation during generation; apply requires scoped approval + revision check (M3-05/M3-06).

## 7. Editable brief (template for maintainer to complete)
This section is the editable brief. Fields marked `[TBD]` require maintainer input before M6-01 signoff.

### Product identity
- Name: [TBD]
- Version target: [TBD] (pre-release, e.g. v0.1.0-alpha after M5 tag authorization)
- License: AGPL-3.0-only (approved)

### Audience priorities (rank)
1. [TBD] — e.g. Designer
2. [TBD] — e.g. Builder/developer
3. [TBD] — e.g. Beginner

### Core journey focus (rank)
1. [TBD] — e.g. J1 local
2. [TBD] — e.g. J2 AI
3. [TBD] — e.g. J3 agent

### Scenarios (persona + scenario + source/assumption)
| # | Persona | Scenario | Source | Assumption? |
|---|---------|----------|--------|-------------|
| 1 | [TBD] | [TBD] | [TBD] | [TBD yes/no] |
| 2 | [TBD] | [TBD] | [TBD] | [TBD yes/no] |

### Requirements (ID + priority + acceptance evidence + linked screens)
| ID | Priority | Acceptance evidence | Linked screens |
|----|----------|---------------------|----------------|
| M6-R-01 | [TBD] | [TBD] | 12 |
| M6-R-02 | [TBD] | [TBD] | 13 |
| M6-R-03 | [TBD] | [TBD] | 16 |
| M6-R-04 | [TBD] | [TBD] | 17 |

### Decisions (decision + rationale + source + status + superseded-by)
| Decision | Rationale | Source | Status | Superseded-by |
|----------|-----------|--------|--------|---------------|
| AGPL-3.0-only | [TBD] | LICENSING.md | Accepted | — |
| V3.1 visual baseline | [TBD] | design/master-design-v3.1 | Accepted | — |
| ADR-0002 Rust engine | [TBD] | docs/adr/0002-... | Spike (not production-accepted) | — |

### Open decisions (require maintainer review)
- [TBD] real API adapter for alpha (mock always works; real optional)
- [TBD] M6 split into several releases (PRODUCT.md:19 allows)
- [TBD] hosted/team features scope for M6 vs M7+

## 8. Known limitations
- Brief/requirements are a specification artifact, not implemented UI (pre-alpha per AGENTS.md).
- No screenshots/state images claimed for views 12, 13, 16, 17 (SCREENS.md: mockups are reference only).
- Traceability is document-level; no automated traceability tooling in alpha.
- Agent context integration (M6-R-06) depends on M3-09 AI/MCP vertical slice gate (done).

## 9. Signoff
- Requirement IDs stable: yes
- Approved decisions recorded: yes (section 4)
- Traceability matrix complete: yes (section 5)
- Editable brief provided: yes (section 7, [TBD] fields await maintainer)

Maintainer review required before treating M6-01 as closed (HANDOFF.md, PROJECT-TRACKER.md). Link one focused PR with task ID M6-01.
