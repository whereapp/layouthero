# Competitive delivery — prioritized implementation plan

**Planning only.** Existing M0–M9, N0-01..12 and the original 60 production work packages retain precedence. This is supplementary competitive acceptance, 42 measurable slices, not 42 separately additive epics. Indicative person-days are rough slices of already planned work (one engineer/QA day, not calendar days, plus review/integration); calibrate with M0 velocity, technical unknowns and availability. No promise of beating rivals by a calendar date.

## First eight weeks: conditional engineering sequence, not a calendar commitment
Assume a focused maintainer/product lead and core/UX/QA capacity; with one builder or unproven graphics/typography targets, phases expand. The gate matters more than the date.

| Indicative window | Showable output | Dependency, go/no-go |
|---|---|---|
| Week 1 | C0-01/02 + N0-01/02: pinned rival evidence, original task fixtures, versioned schema proof, reproducible environment | No production app. Confirm no copied assets, freeze comparison; if rival inaccessible mark unknown. |
| Week 2 | N0-03/04: license review, compiled experimental CLI commands and rollback/replay | Accept exact target dependency closure before consuming unapproved external code. |
| Week 3 | N0-05/06/07: fixed/fill/hug layout, dirty oracle, text and CPU display-list proof | Same editable fixture and actual PNG, bounds/hit/reference correctness. |
| Week 4 | N0-08/09/10, C0-03/04: WASM, actual GPU/offscreen/native surface proof if accessible, fair benchmark pilot | Hardware blocker or incompatible renderer -> keep draft and resolve, not pretend pass. |
| Week 5 | N0-11/12, C0-05: SBOM/license, error/security tests, reviewed ADR | Stop here until explicit owner approval + evidence. |
| Week 6 (only after gate) | M1-01/02/03: production Cargo and WASM workspace, CI, schema, transactions, C1-03 portion | One PR per dependency-ready vertical proof; no full desktop build yet. |
| Week 7 (conditional) | M1-04/06/08/09: render editable simple frame, actual storage/recovery, C1-02/04 | Existing M1 dependencies govern exact sequence; local and WASM fidelity tests. |
| Week 8 (conditional) | M1-05/07/10/11/12: V3.1 shell, no-account project, legal command CLI, undo, C1-01/05/06 | Demonstrate one end-to-end editable local workflow with tests and evidence; if not ready, extend M1. No alpha claim. |

Week 5 is not a guaranteed native-engine choice; N0 could need more time and backend assessment. Web-first alpha is retained. macOS native surface/benchmark proof during M0 is not a full native editor release. If owner changes roadmap to macOS-first, propose separate ADR and explicit screen/host/backlog dependency rebaseline before coding. Do not fork state engines.

## Follow-on stage outcome and decision
| Stage | Slice count | Demonstrable result | Release / business decision |
|---|---:|---|---|
| C0 / M0 | 5 | Verified evidence and accepted engine gate | Decide native proposal; stop if blocked |
| C1 / M1 | 6 | Real local editor + CLI, save/restore/undo | Internal vertical slice |
| C2 / M2 | 5 | Real reusable system, 3 original kits, responsive proof | Developer/design partner early preview only if approved |
| C3 / M3 | 6 | Agent proposal + explicit scoped atomic edit + MCP | Validate real providers, no uncontrolled changes |
| C4 / M4 | 5 | Deterministic lint + real clean build/handoff | First verified brief-like fixture→design→code loop |
| C5 / M5 | 4 | QA, accessibility, self-host/security, performance | Web alpha candidate (owner approves release) |
| C6 / M6 | 8 | Full Product Map, exploration, coverage, collaborative handoff, comparative proof | Competitive beta/V1 only when actual gates pass |
| C7 / M7–M9 | 3 | Native platforms, tablet, extensions | Separate per-platform release, no all-OS promise |

**Critical path:** C0-01→02→03→05 + native N0; C1 transaction/precision/shell → C1-06; C2-01 & 02→03→04→05; C3-01→02→03→04/05→06; C4-01→02→03/04→05; C5-01/02→03→04; C6 graph & advanced precision → branch/coverage → mapping/collab → comparative beta; C7 platform sequence. Parent work packages may have additional dependencies; check original crosswalk before choosing PR order. Never bypass engine gate or claim an untested product.

## Machine-readable implementation slices
Use [backlog.json](backlog.json) for exact title, original parent IDs, explicit supplementary dependencies, accountable role, deliverables, measurable acceptance, metric IDs, rough effort and planned status. Do not treat effort sums as a new budget; validate capacity and reprioritize after pilot.

| ID | Parent | Supplementary dependencies | Deliverable / outcome | Acceptance metric |
|---|---|---|---|---|
| C0-01 | M0-01 | — | Refresh direct rivals and evidence | S01–S16 |
| C0-02 | M0-01 | C0-01 | Freeze synthetic task oracle | K01,K03,K04 |
| C0-03 | M0-03 | C0-02 | Run comparative pilot | K07,K12 |
| C0-04 | M0-01 | C0-01 | Baseline first-run UX and switching friction | K11 |
| C0-05 | M0-04 | C0-03, C0-04 | Review strategy and architecture decision | K01,K07,K12 |
| C1-01 | M1-07 | C0-05 | Local project fast path | K08,K11 |
| C1-02 | M1-08 | C0-05 | Precision canvas and input | K07,K10 |
| C1-03 | M1-03, M1-06 | C0-05 | Atomic edits & canonical persistence | K08,K13 |
| C1-04 | M1-04, M1-09 | C1-03 | Text/shape fidelity and native parity | K07,K10 |
| C1-05 | M1-11 | C1-03, C1-04 | Headless local command loop | K08,K13 |
| C1-06 | M1-12 | C1-01, C1-02, C1-03, C1-04, C1-05 | First workflow gate | K07,K08,K10,K11 |
| C2-01 | M2-01 | C1-06 | Responsive semantic layout oracle | K01,K07 |
| C2-02 | M2-03 | C1-06 | Portable design tokens and themes | K01,K09 |
| C2-03 | M2-04 | C2-02 | Reusable component semantics | K01,K08 |
| C2-04 | M2-02, M2-05 | C2-01, C2-03 | Curated editable starting kits | K01,K10 |
| C2-05 | M2-06 | C2-04 | System and layout gate | K07,K08,K09 |
| C3-01 | M3-01, M3-02, M3-03 | C2-05 | Provider parity and broker | K06,K13 |
| C3-02 | M3-04 | C3-01 | Scoped task composer | K05,K13 |
| C3-03 | M3-05 | C3-02 | Proposal diff + approve/rollback | K08,K13 |
| C3-04 | M3-06 | C3-03 | Permissions and adversarial tests | K13 |
| C3-05 | M3-07, M3-08 | C3-03, C3-04 | Real MCP tool loop and external clients | K08,K13 |
| C3-06 | M3-09 | C3-05 | AI vertical gate | K05,K06,K13 |
| C4-01 | M4-01 | C3-06 | Deterministic quality rule set | K01,K10 |
| C4-02 | M4-02 | C4-01 | Semantic export IR and HTML/CSS/React | K09,K10 |
| C4-03 | M4-03, M4-05 | C4-02 | Verified delivery bundle | K01,K09 |
| C4-04 | M4-04 | C4-02 | Permitted interoperability lane | K08,K09 |
| C4-05 | M4-06 | C4-03, C4-04 | Delivery gate | K09,K10 |
| C5-01 | M5-01, M5-04 | C4-05 | Alpha state and accessibility audit | K10,K11 |
| C5-02 | M5-02, M5-03 | C4-05 | Self-host, privacy and cost meters | K08,K13,K14 |
| C5-03 | M5-04 | C5-01, C5-02 | Comparable alpha performance gate | K07,K12 |
| C5-04 | M5-05 | C5-03 | Truthful alpha release candidate | K08,K10,K11,K13 |
| C6-01 | M6-01, M6-02 | C5-04 | Structured brief and Product Map | K01 |
| C6-02 | M6-04 | C6-01 | Parallel exploration and semantic branches | K05,K08 |
| C6-03 | M6-03, M6-05 | C6-01 | State coverage and prototype validation | K01,K10 |
| C6-04 | M6-06, M6-07 | C6-02, C6-03 | Real component mapping and scoped Git handoff | K09,K13 |
| C6-05 | M6-08, M6-09 | C6-01 | Concurrent work and team control | K08,K13 |
| C6-06 | M6-10 | C5-04 | Professional precision extension | K07,K10 |
| C6-07 | M6-11 | C6-02, C6-03, C6-04, C6-05, C6-06 | Blind competitive benchmark and partner trial | K01–K14 |
| C6-08 | M6-12 | C6-07 | Competitive beta decision | K01–K14 |
| C7-01 | M7-01, M7-02 | C6-08 | Native macOS first host then supported Windows/Linux | K07,K08,K10,K11,K12 |
| C7-02 | M8-01, M8-02 | C7-01 | Tablet review and native touch editing | K08,K10,K13 |
| C7-03 | M9-01, M9-02 | C7-02 | Extension and website verification lane | K09,K13 |

## Scope negotiations and risk
- Current high-risk path is building a professional native core; one feature-complete vertical workflow beats hundreds of skeletons. M0 gates include dependency/license, numerical performance, text and real edit/save/recovery. Reassess backend first, not entire document engine.
- Full Product Map/Multi-screen/branches are M6 on current baseline. Design partner feedback may show the wedge is needed earlier; changing this requires explicit owner rebaseline, not silent bypass. In interim M3 can carry explicit task constraints and M4 can assess frozen synthetic requirements.
- No feature count race: 100+ MCP calls already exist elsewhere; a smaller typed safe set with coverage evidence wins only if users finish real tasks faster. Expand only with use cases and conformance.
- Interoperability and code mapping bounded, no proprietary exact UI/assets or false perfect formats. Evidence per adapter, feature flags, unknowns. Decline unsupported output rather than silent degradation.
- Paid products only after community adoption and verified support/cost profile. Team roles/governance/cloud service need separate privacy/security and commercial authorization. Native desktop first is optional owner decision, not assumed.

