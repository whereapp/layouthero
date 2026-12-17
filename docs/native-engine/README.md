# LayoutHero Native Engine 1.0 — Master proposal

**Status: design proposal / M0 research track, 2026-12-16. Nothing described here is implemented or benchmarked as a new engine.** Maintainer decision and native M0 results must precede production scaffolding. Original OpenPencil benchmark and [ADR-0001](../adr/0001-engine-evaluation.md) remain historical evidence. See [ADR-0002](../adr/0002-native-engine-direction.md).

## Decision in one sentence
Build LayoutHero's own portable Rust document, transactions, geometry, semantic layout, display-list, text layout orchestration, scene queries, quality, project intelligence and export pipeline. Use narrowly scoped lower-level graphics, shaping, Unicode, codec and OS libraries only behind replaceable interfaces. OpenPencil, Figma and Penpot are comparison/interoperability targets, never runtime authorities. No OpenPencil dependency in the shipping graph, including transitive dependencies.

“Native” means an owned compiled engine, not rewriting GPU drivers, font shaping or cryptography. Desktop/mobile clients should use native platform UI/graphics surfaces where supported rather than a WebView shell. The browser remains a first-class WebAssembly client of the same Rust engine, not a second JS implementation. Preserve web-first alpha from V3.1; the full desktop/mobile products remain M7/M8. If the owner instead wants native desktop first, this is a roadmap change requiring explicit decision, not a silent assumption.

## Product thesis
OpenPencil already documents editable designs, AI tools, MCP, CLI, headless read/edit/export and file interoperability. Merely advertising those capabilities or "AI-native" is not differentiation. We aim to win a defined workload: create a multi-screen product from a brief, maintain coherent components/tokens across screens, show missing states and dependency-scoped typed patches, prove changes at several breakpoints, export useful semantic code, and do all this locally with fast predictable editing. Users choose between manual precision and safe agent automation; the same document is used in both paths. No claim of superiority until comparable technical and human studies support the exact claim.

### Deliverables in this package
1. [Architecture and ownership](ARCHITECTURE.md) — Rust workspace, module seams, dependency/risk strategy.
2. [Document, commands and storage](DOCUMENT-COMMANDS.md) — proposed v1 format/invariants, transaction flow, durability, branching.
3. [Geometry, layout, rendering and text](RENDER-LAYOUT.md) — algorithms, invalidation, quality tiers and native/WASM parity.
4. [Native clients and integration boundaries](PLATFORMS.md) — native desktop/iPad, web client, CLI/runtime, distribution, accessibility.
5. [AI-native product and interoperability](AGENTS-EXPORT.md) — scoped tools, proposals, design intelligence, code export.
6. [Benchmark and acceptance contract](BENCHMARKS-QUALITY.md) — fair comparison, hardware, corpus, performance targets, quality gates.
7. [Execution, risks and handoff](EXECUTION.md) — native M0 work, mapping to all 60 existing work packages, dependency-ordered production milestones.
8. [Machine-readable native M0 backlog](native-m0-backlog.json), [benchmark contract](benchmark-contract.json) and [60-task crosswalk](milestone-crosswalk.json) — planned tasks and targets, not results.

## Scope and compatibility with Master Plan V3.1
- Retain 65 reference routes, 69 named component specimens, and 72 supplemental scenarios as visual requirements only. The original Cloud Studio five stages and data/UI separation remain. No competitor UI cloning, assets or proprietary format implementation by copying it.
- Existing 60 M0–M9 work packages and screen owners retain their IDs and dependencies. Native M0 tasks elaborate M0-02/03/04; no release expands scope silently. M1 local vertical slice; M2 layout/library; M3 AI/MCP; M4 quality/export; M5 alpha hardening; M6 beta/V1; M7 desktop; M8 tablet/mobile; M9 extensions. The future engine 1.0 is a production capability goal, not the next commit.
- No account/API paid requirement for local core; original project license remains AGPL-3.0-only. Any dependency is reviewed with its actual license, feature closure, SBOM, notices, target binaries and supply-chain evidence. No blanket guarantee based on root names or language.
- M0 may prototype only narrow proofs. Existing OpenPencil results are useful comparators, not an accepted native winner. No production code, release, migration or merge is requested by this proposal.

## What “better” must mean
| Dimension | Candidate advantage to prove | Evidence gate |
|---|---|---|
| Precision | Stable canonical geometry and reproducible typography | Same editable fixture across native/WASM/CPU outputs, bounded tolerances and explicit diagnostics |
| Performance | Incremental edits and GPU viewport performance under large documents | Equal-function cold/warm tests, 500/5k/50k nodes, measured percentiles and memory |
| Agent productivity | Better full-product brief coverage, semantic consistency and fewer corrective operations | Same model/budget/prompt corpus, blind human quality scores, deterministic validation |
| Safety | Scoped proposals, protected document revision, recoverable operations | Negative auth/conflict/replay/injection and crash tests; no unauthorized mutation |
| Portability | Shared core across OS and browser; local headless workflow without Node/Chromium | Clean native CLI and platform builds, offline lifecycle and roundtrip |
| Handoff | Semantic code, component mapping and honest unsupported diagnostics | Source tree builds; equivalent render comparisons and accessibility markup checks |

Do not optimize speed by dropping features, compare different node definitions, use a faster model only for LayoutHero, or market planned features as shipped. The comparative claim may be narrow (e.g. "faster incremental layout on the tested fixture"), never a blanket superiority claim from one synthetic run.

## Source references (accessed 2026-12-16)
- OpenPencil capabilities: https://openpencil.dev/overview/features and https://openpencil.dev/developers/ — upstream advertises capabilities; confirm them in the pinned comparative version before scoring.
- WGPU cross-platform backend API: https://wgpu.rs/doc/wgpu/index.html — candidate, not installed or pinned here.
- Vello renderer families: https://github.com/linebender/vello and https://github.com/linebender/vello/blob/main/ARCHITECTURE.md — candidate maturity varies; benchmark, do not assume production readiness.
- HarfBuzz shaping: https://harfbuzz.github.io/shaping-concepts.html and https://harfbuzz.github.io/shaping-and-shape-plans.html — shaping is not complete paragraph layout.
- Unicode BiDi: https://www.unicode.org/reports/tr9/ — pin the applicable Unicode revision in M0.
- Apple native view integration: https://developer.apple.com/documentation/swiftui/appkit-integration — actual native surface lifecycle proof still required.

## Competitive product strategy (proposed)

[Competitive Advantage & Delivery Plan](../competitive/README.md) adds broader rival comparison, 24 original briefs and a measurable brief-to-verified-product workflow. Retain all native M0 proof requirements; document evidence alone is not measured superiority. It does not choose a vendor dependency or change the web-first alpha roadmap.
