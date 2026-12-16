# Native implementation roadmap, gates and risk register

Status: planning only; proposed decomposition of the existing M0–M9 contract. Do not start production scaffold before native candidate and license/ADR gate. Retain all original screen ownership, 60 package IDs and dependencies. `milestone-crosswalk.json` maps each existing item exactly once; `native-m0-backlog.json` is the dependency-ordered M0 elaboration. The native alternative is not approved by virtue of this document.

## N0 — engine decision proof, isolated benchmark only
| ID | Depends | Deliverable / evidence gate |
|---|---|---|
| N0-01 | — | Reconcile requirements with V3.1 and original 60 task IDs; owner confirms owned native engine + web-first; freeze common fixture definitions, source/benchmark versions and required comparison semantics. |
| N0-02 | N0-01 | Trial fixed-unit schema in Rust, Cargo lock and `wasm32` target proof; canonical JSON exact, invalid finite/overflow/IDs error and interface version plan. Isolated experimental crate, not published schema. |
| N0-03 | N0-01 | Audit/pin candidate low-level raster/shaping/Unicode/GPU/binding/storage crates, exact transitive selection for native/WASM feature targets and actual notices; license risk inventory/allowlist before importing external code. No upstream editor crate in candidate runtime. |
| N0-04 | N0-02,N0-03 | Native CLI proof: commands, stable IDs, canonical disk JSON, atomic batch, stale/idempotency/undo/redo checks, bounded fault cases. No AI or UI. |
| N0-05 | N0-04 | Original fixed/fill/hug-container row/column/padding/gap solver, full oracle and incremental dirty proof, 500 real canonical nodes and 3 widths; exact geometry and bounds; invalidate only affected entries and record counts. |
| N0-06 | N0-03,N0-05 | Real text shaping/wrap with licensed pinned fixture font, baseline/cluster mapping, Unicode representative stress, no silent missing font; exact metric definition and diagnostic. |
| N0-07 | N0-06 | Display list + native CPU raster backend: same fixture PNG from Rust executable, shape and text visibility, clip/hit transforms, roundtrip+changed content render, artifact/diff; no Node/Chromium. |
| N0-08 | N0-07 | WASM worker + same command/layout/raster proof, compare canonical JSON, geometry and reference PNG; no independent JS model, capability/fallback and lifecycle tested. Browser shell proof only. |
| N0-09 | N0-07,N0-08 | GPU adapter draw from same display list, native surface/offscreen proof on named hardware and browser GPU when present, compare reference and GPU visual tolerance; simulated lost-device/resize/dispose and CPU fallback. If required hardware unavailable, record block; explicitly reassess rather than claim parity. |
| N0-10 | N0-08,N0-09 | Re-run F01 with pinned OpenPencil and native candidate same reference hosts/backends/functionality; 5k stress and dirty edit; report cold/warm p95, frame scheduling, memory, feature gaps, raw samples. No superiority without comparable evidence. |
| N0-11 | N0-03,N0-10 | Final exact lock and target binary dependency closures, SBOM, source/notice and font asset mapping, audit/fuzz/negative storage/FFI and import limits, no competing engine in shipping graph; close license and safety blockers or narrow proposal. |
| N0-12 | N0-10,N0-11 | Reviewer validates evidence and fallback decision; record measured rubric (license hard gate per prior QUALITY.md, same scoring dimensions and additional native/AI evidence later); maintainer approves/rejects ADR. Only then M0-04 close and M1-01 starts. |

N0-03 baseline comparison dependency review is separate from target runtime; old OpenPencil distribution gates never inherited as production obligations by mere benchmarking. If comparator cannot safely execute, isolate and mark limitation. No unsupported feature presented as equivalent. N0 outputs are focused PR(s), experimental code under benchmarks; source includes explicit no production marker. Record test commands and results, keep failure samples and actual package versions. No advanced UI or expansive crate architecture before vertical proof.

## Production migration of existing backlog
| Milestone | Native-engine change | Gate unchanged / added |
|---|---|---|
| M0 | Prefer native candidate; existing OpenPencil evidence as isolated reference and ADR-0002 proposed | All N0 proof, license/decision gate; mapping unique. |
| M1 (12 tasks) | Cargo native core, typed command service + native CLI, WASM worker and V3.1 web shell, own CPU/GPU adapter, local storage/accessible graph | Real create/edit/persist/reopen/undo and headless rendering; same snapshot semantics native/web; no second state engine. |
| M2 (6) | Own deterministic auto layout, assets, tokens, components, responsive variants | Nested fixed/fill/hug/min/max, text and responsive oracle, alias/cycle/instance propagation, fixture archive and library UI. |
| M3 (9) | Native SDK and native MCP gateway + mock/live independent providers; scoped proposal pipeline | Auth/approval/replay/rollback/cancel/adversarial tests, external client real tools, user-reviewed diff. |
| M4 (6) | Native deterministic quality + export IR, local real HTML/CSS/React builds, host interoperability isolated | Diagnostics and traceability, rendered comparison, local outputs, supported host subset, no false roundtrip. |
| M5 (5) | Reference hardware performance and browser matrix, secure optional self-host, user workflows and hardening | Public alpha only after CI, clean install, accessibility/usability, security/SBOM, backup/restore and actual release authorization. No broad parity claims. |
| M6 (12) | Product graph, multi-screen coverage, branch comparisons, code mapping, host adapters, collaboration, advanced vectors and design intelligence | 65 routes + supplementary families with actual supported behavior; controlled AI benchmark and native domain quality; no proprietary file format equivalence claim. |
| M7 (2) | Real native macOS/Windows/Linux host shells; no WebView wrapper assumption | Actual native surface/inputs/storage/sign/update/rollback/OS accessibility. Native release separately gated. |
| M8 (2) | Native iPad/iOS viewer/review then touch editing; Android lane later proof | Device/pencil/touch/IME/lifecycle, safe approval, offline recovery, platform scope verified. |
| M9 (2) | Sandboxed extension ecosystem and authorized website adaptation | Scoped runtime, reviewed APIs, permission/IO and fidelity evidence, no unrestricted arbitrary code in command path. |

## M1 first execution slices after approval
The user should get a real editable local workflow before hundreds of components or routes. Use original V3.1 UI tokens and shell. M1-01..M1-12 crosswalk in machine-readable file (existing acceptance is cumulative). Suggested PR sequence: clean workspace/toolchain/CI → versioned doc/invariants/fixtures → commands/history and failure recovery → projection CPU/WASM rendering and local CLI → real V3.1 shell and accessible selection/layers → known supported edit/save/reopen/undo/export E2E. Dependency-ready UI work may proceed only after M0; no simulated route success. Native shell surface proof does not authorize full desktop app in M1, web remains first delivery.

## Risk register and fallback gates
| Risk | Signal / impact | Mitigation / fallback |
|---|---|---|
| New engine breadth delays usable editor | Unfinished vector/text features, many crates without E2E | Narrow M1 to frame/rect/ellipse/text and deterministic editing; advanced vector effects/path ops M6; one vertical slice/PR. |
| Rust/FFI/WASM mismatch | Native and browser manifest/hash or resource lifetime divergence | Core pure/typed; same fixture and differential tests, avoid host JS copy; switch boundary transport or narrow unsupported performance feature. |
| GPU/backend maturity | Device loss, clip/glyph mismatch, poor driver support | CPU reference authoritative, tested adaptive fallback; isolate wgpu/Vello alternatives and pin exact compatible feature set. Reassess backend N0-09; no whole editor dependency. |
| Text correctness and font provenance | Invalid caret, text overflow, missing fallback, license mismatch | Proven shaping/Unicode/font data, licensed pinned fixture, actual IME/RTL cases, explicit unsupported diagnostic, no font redistribution without review. |
| Native host duplication | Platform UI implements domain logic twice | Generated schemas and same Rust SDK; original native control implementation only, OS matrix phased M7/M8. |
| Incremental layout bugs | Stale pixels/incorrect geometry after complex mutation | Differential reference, cache keys by inputs, dirty dependency tracking; fall back full recompute with measured diagnostic. |
| Large docs / memory pressure | Long load/frame duration, device allocation failure | Culling, tiling, budgets, bounded snapshots, progressive load explicit, export isolated; 5k/50k stress evidence and no guarantee. |
| Data integrity / collaboration | Partial writes or stale updates | Atomic journal, revision checks, one-writer M1, recover/export, separate CRDT/merge ADR M6; no silent overwrites. |
| AI/security abuse | Model asks for unauthorized scope, untrusted import/code | Strict typed commands, one-use scoped approvals, deny arbitrary shell/network, parser sandbox, rate/time limits, red-team and audit. |
| License/supply chain | Missing notices, incompatible binary or transitive app editor | Pin versions/actual texts/feature closure/SBOM; hard gate; replace library or omit not-required assets, avoid “MIT” assumption. |
| Unsupported interop | User expects perfect `.fig` or code round-trip | Official permitted adapters with feature mapping and diagnostics, no exact proprietary guarantee, roundtrip benchmark. |
| Misleading performance/AI claim | Faster simple geometry but weaker features, tests on different hosts | Match nodes, shapes, fonts/backends and budgets; compare actual product journeys and publish limitations, no unqualified superiority. |

## Staff/workstreams and decision checkpoints
Rather than estimating dates without team velocity, plan effort by proof gates. After N0, core/schema+transactions, renderer/layout+text, web UX/accessible shell, QA/security+benchmark, and SDK/interop tracks are logical owners; one designated owner per public interface and integration PR, no circular ownership. Start with one cross-functional path; open follow-on only after vertical acceptance. Native host team added when M7 ready. Dependencies topologically ordered, estimates in small PRs after actual N0 data. Public API/file format/license/security, irreversible changes and release require human review. Keep review status planned/in-progress/blocked/done only from actual evidence; original UI remains independently designed.

## What owner must decide
1. Approve the independent Rust engine trial and **no OpenPencil shipping dependency** policy; retain existing comparator proof.
2. Confirm interpretation: native core + native clients later, web-first remains, or explicitly change roadmap to macOS-first. This proposal assumes web-first and macOS native surface proof only before M1.
3. Approve benchmark task rules/targets as provisional and access to named test hardware if possible. No blanket supremacy or release authorization. Conclude N0 with tested alternatives and chosen pinned backend, then approve ADR and M1 kickoff. If any hard gate fails, narrow supported scope and repeat proof; escalate decision rather than silently switch architecture.
