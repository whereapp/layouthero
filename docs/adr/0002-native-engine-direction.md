# ADR-0002 — Independent compiled LayoutHero engine

Date: 2026-12-16. Status: **PROPOSED** (planning request; not yet approved/validated for production). If approved and native M0 passes, supersedes the preferred production direction in [ADR-0001](0001-engine-evaluation.md), not its experimental evidence. Full proposal: [Native Engine 1.0](../native-engine/README.md).

## Context
The M0 OpenPencil proof renders 500 canonical nodes with exact reference geometry and browser/Node RGBA parity for a restricted fixture. In the mitigated lock, 209 components were inventoried, npm audit had zero reported findings, one scoped dependency override and distribution/notice/provenance checks remained open. Candidate warm layout+geometry p95 was 6.893/4.215/3.532 ms at 320/390/768; the original minimal geometry-only baseline was 0.988/0.907/0.658 ms. Software viewport p95 draw+flush was 18.5 ms, rAF 16.8 ms. At 5k nodes warm layout+geometry p95 was 43.802 ms. These are historical narrow proofs, not evidence that a native engine wins. OpenPencil already has a broad editor and agent ecosystem; replacing it is a substantial engineering commitment.

## Alternatives
| Alternative | Strength | Risk / choice |
|---|---|---|
| OpenPencil core | Earlier vector/text/layout functionality demonstrated | Large dependency graph, beta API churn, product coupling and unclosed notice/override risk. Keep as isolated benchmark/interop target, not planned shipping dependency. |
| Own TypeScript+DOM/SVG | Fast initial semantic web implementation, simple reference oracle | Multiple runtime boundaries for desktop/native headless and advanced vector rendering. Retain as fixture oracle only, not a parallel product engine. |
| Own Rust core with existing low-level raster/shaping libraries | Native CLI and host bindings, owned model/operations/layout, safe replaceable rendering pipeline | More up-front implementation and maintenance; requires proof before M1. **Recommended trial.** |
| All primitives including raster/shaping/GPU driver from scratch | Maximum theoretical control | Unnecessary safety, text correctness and platform burden; reject for present scope. |

## Proposed decision
1. Rust Cargo workspace owns canonical model, graph, commands/history, layout, display list, hit test, text paragraph orchestration, quality and exporter IR. Compiled native for headless and desktop; Rust WASM for web; thin typed host adapter. No competing mutable state in host, GPU, AI or importer. Native platform chrome in M7/M8, web-first remains as previously approved.
2. Candidate GPU adapter uses wgpu and a bounded 2D raster implementation (Vello GPU or own minimal tessellation depending spike); CPU reference can be Vello CPU or alternative small vector library; shaping adapter HarfBuzz or audited compatible Rust shaper plus Unicode segmentation/bidi/line break. These are options to pin/evaluate, not selected licenses or claimed parity. No editor-engine dependency. Keep initial crate count small.
3. Build original design and semantics; no upstream editor code, proprietary Figma UI, closed file format promise or competitor assets. Maintain MIT for LayoutHero original work; license review is a hard gate. Versioned format not published until maintainer review. No OpenPencil packages in any production build graph; dependency allowlist and CI scan planned.
4. OpenPencil comparator remains external, versioned in existing benchmark directory. Never ship its code simply to reach parity. Feature gaps explicitly deferred with supported workarounds. The quality target is independently evidenced; not a claim that Rust or wgpu automatically outperforms JS/CanvasKit.

## Consequences
Higher R&D scope, especially rich text, vector precision, incremental graph layout, accessibility, rendering and cross-platform lifecycle. We trade fastest time-to-feature for long-term engine ownership. Preserve first usable vertical workflow, avoid designing all complexity before runnable proof. Native macOS/Windows/Linux packages later; Apple Silicon test lane first because of maintainer hardware, not an exclusive OS commitment. Initial web CPU fallback remains if GPU support unavailable. If Rust/WebAssembly proof, portability or rendering hard gate fails, narrow supported semantic features and choose a different low-level backend behind same interfaces; reassess architecture explicitly rather than quietly introduce OpenPencil or claim missing functionality.

## Approval gate
Complete N0-01..N0-12 in [execution plan](../native-engine/EXECUTION.md), including exact dependency/license audit, native and WASM proof, all shared fixture widths, text/wrapping and editable hit tests, deterministic disk and atomic rollback, performance and memory with honest misses. Maintainer approves ADR after evidence. The M0-04 production gate remains open until then; no M1 production implementation, public file-format commitment, main merge or release authorization from this document. The previous direction is still experimental, not adopted production code.
