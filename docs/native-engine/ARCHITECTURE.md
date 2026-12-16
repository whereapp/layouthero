# Native engine architecture and ownership

Status: proposed contracts. Nothing below is a released package or ABI. Initial production work depends on native M0 gate. Design intent is a native Rust library and executable with a browser-WASM build; no requirement for JS runtime in native headless workflow.

## System boundaries

```mermaid
flowchart TD
  U[Native UI or browser shell] --> C[Typed host SDK]
  T[CLI and MCP gateway] --> C
  A[Agent jobs / review UI] --> C
  C --> K[Command and revision service]
  K --> D[Canonical document snapshot]
  K --> S[Port-specific storage transaction]
  D --> L[Incremental semantic layout]
  D --> Q[Project graph and quality analysis]
  L --> H[Text layout and scene query]
  H --> R[Display list and render cache]
  R --> G[GPU adapter]
  R --> P[CPU reference adapter]
  D --> E[Semantic export IR]
  L --> E
  X[Untrusted import parser] --> K
```

Authority is `DocumentSnapshot + revision` published only by the command service. Geometry, render resources, text measurements, thumbnails, spatial index, AI context, exported code, diagnostic evidence, UI gesture previews, and collaboration views are derived or proposals. Never let a renderer or a host mutate the canonical graph by reference. Do not fork the same business logic into Swift, TS, Python or a plugin. Do not share network/AI SDKs with core.

## Proposed workspace — start small

At M1-01 create only `crates/core`, `crates/renderer`, `crates/cli`, `crates/wasm`, `apps/web` and `fixtures`, plus a Cargo root/locked tooling. The following are logical boundaries; split crates only when tested public boundaries or build isolation require it.

| Domain | Owns | Dependency direction / restrictions |
|---|---|---|
| `lh-core` | Document, scene graph, validated commands, revisions, serialization | Pure Rust, no OS, JS, GPU, network, provider or database imports |
| `lh-geometry` | Transforms, path representation, bounds, hit tests, snapping primitives | Core value types; checked coordinates; no UI |
| `lh-layout` | Deterministic constraint/flow layout, dirty tracking, diagnostics | Core, geometry, `TextMeasure` contract; own semantics, no upstream editor |
| `lh-text` | Font manifest/resolution, line layout, glyph clusters, caret mapping | Pinned shaping/Unicode/font parser via adapter, no OS font metrics in deterministic mode |
| `lh-render` | Display list, scene index, tiles, draw ordering, damage, resource budgets | Read-only graph/layout, no command writes |
| `lh-render-cpu` | Raster/reference implementation | Display-list ABI only; pure headless software path; no browser runtime |
| `lh-render-gpu` | WGPU resource lifecycle and GPU drawing | Same display list; hardware-independent semantics in shared core |
| `lh-storage` | Snapshot/journal transaction adapter, assets, migration staging | OS bindings only outside core; explicit persisted revision |
| `lh-quality` | Constraint, responsiveness, accessibility and consistency facts | Core/layout snapshot; rule IDs; evidence not mutations |
| `lh-export` | Typed semantic export tree, SVG/raster, HTML/CSS/React adapters | Core/read-only layout; unsupported diagnostics; no eval |
| `lh-sdk` | Typed request/response, session API, capability negotiation | Domain API only; no direct access to private graph |
| `lh-wasm` / `lh-ffi` | Browser and native host bindings, ownership and errors | Explicit handles and serialized buffers; no domain logic |
| `lh-cli` | Native executable, scoped project root, JSON stdout | SDK + native storage/render adapters; no Node/Chromium |
| `lh-mcp` / `lh-ai` | Protocol/transport, orchestration, credential broker, approval and context | SDK, scoped transport; no graph writes outside commands |
| `lh-import-*` | Format-specific sandboxed readers and mapping | Normalized proposed document or commands; no remote fetching by default |
| `apps/web`, `apps/macos`, `apps/windows`, `apps/linux`, `apps/ipados` | Original V3.1 chrome, keyboard/input accessibility, OS surfaces | Host SDK; platforms added only under their roadmap milestones |

Use explicit feature flags and target-specific adapters. Production dependency graph forbids `@open-pencil/*`, a competing app/engine SDK or bundling the benchmark. Keep benchmark code and fixture adapter separate from shipping binaries. Test dependency closure of Cargo native/WASM and package-manager web graphs; when available, include native dynamic libraries and bundled assets, not only manifest declarations. Review licenses and source provenance and record allowlist. No production pin claimed by this plan.

## Domain data and threading
- One document executor serializes writes per project/branch; reads use immutable revision snapshots. Avoid a giant global mutex. Jobs take snapshot references with leases/quotas; cancel stale render/quality jobs using epoch + revision IDs. A late result cannot overwrite a newer UI view or apply edits. No reader holds a write lock during I/O or GPU work.
- Responsiveness: input posts one typed intent, preview is transient, gesture ends in one batch. Current revision plus view epoch chooses published layout/display frame. If rendering falls behind, preserve committed status and display last complete revision with explicit pending state; coalesce previews, never coalesce/dismiss committed transactions.
- Initially use straightforward indexing and immutable snapshot/clone reference implementation. Profile before persistent vectors, arenas or SoA optimization. Introduce generational internal handles for stale access detection; external stable IDs never depend on allocator, array index, pointer or GPU object. Stable child ordering via explicit ordered IDs; derived caches use `(document, revision, node, width, font set, scale bucket, theme)` and dirty stamp rather than entire revision where safe.
- Native CPU export/quality can be scheduled in bounded worker pools separate from the UI/render thread; wasm initial single-threaded Worker for document/layout and unsupported-feature fallback. SharedArrayBuffer/multithreaded wasm is an optional later capability after browser isolation/security and memory tests, not required for offline path.
- Surface loss or memory pressure evicts derived data only; the engine retains the canonical document. On failed GPU init, select tested CPU backend and diagnose degradation. No mandatory external renderer service or account.

## Conceptual versioned SDK (schema, not frozen ABI)
```text
Engine.open(snapshot, limits) -> Session, diagnostics
Session.read(revision?, selection, depth, cursor) -> bounded snapshot projection
Session.preview(expected_revision, operations, actor_scope) -> Proposal, evidence
Session.commit(proposal_ref, approval_ref, expected_revision) -> Revision, ChangeSet
Session.undo(expected_revision, operation_id) -> new Revision | Conflict
Session.layout(revision, viewport, font_manifest) -> LayoutSnapshot
Session.hit_test(layout_generation, screen_point, viewport_transform) -> NodeId, subtarget
Session.render(revision, target, region, quality) -> Artifact or Frame
Session.export(revision, target, profile, selection) -> Artifact, Diagnostics
Session.close() -> resource disposal
```
Transport validates limits and permissions before decoding expensive operations. Handles opaque, scoped and invalid after close; outputs include revision, schema, diagnostics, truncation status and capability set. No raw pointer exposed to JS. Native FFI must establish explicit allocator/free contract, lengths, error codes, panic containment and ABI negotiation. Prefer encoded requests for early proof; optimize data copies after measuring. Browser worker transferables for display/artifact buffers where supported. Native and WASM fixture commands run the same Rust logic and compare canonical JSON/hash excluding nonsemantic metadata; no host-specific silent transformations.

## Dependency decision matrix for M0 (candidates, verify exact releases)
| Layer | Candidate / fallback | Required proof |
|---|---|---|
| GPU API | wgpu (native Metal/DX12/Vulkan and web variants subject to adapter) | Native surface/offscreen draw, browser adapter limits, device loss, color and alpha, supported hardware |
| 2D GPU raster | Vello GPU, or simple own tessellation adapter on wgpu for limited shape subset | Fills/strokes, AA, glyph runs, clip stack, memory, feature parity; no reliance on experimental compute path by default |
| CPU raster | Vello CPU or a small audited vector library such as tiny-skia | Reference rectangle/path/clip/glyph output, deterministic CPU region export and license across targets |
| Text shaping/font | HarfBuzz or audited Rust shaper with font parsing and Unicode algorithms | Clusters, metrics, ligatures, RTL, fallback, variable fonts, licenses; no custom crypto/shaper from scratch |
| Browser bridge | wasm-bindgen or equivalent audited binding plus typed generated requests | Worker load, explicit response bounds, snapshot parity, no duplicated model logic |
| Serialization/CLI/storage | small audited Rust libs and OS APIs as appropriate | canonical output, limits & recoverability; no dependency by default if std is enough |
| Native window shell | minimal surface proof; SwiftUI/AppKit macOS, OS-native windows later | Focus, DPI, text input, lifecycle, keyboard, accessibility and GPU fallback |

For each candidate record commit/version, root+transitive SPDX/license texts and source provenance, enabled feature sets per target, unsafe/FFI surface, artifact size, reproducibility, build graph, audit findings, known unsupported behavior and fallback. Pin only after test; no dependency numbers or toolchain versions invented. Avoid a second full rendering framework solely for a UI control. Prefer reference CPU backend when exact export reproducibility matters and GPU interactive backend when it meets visual tolerance.

## Security boundaries, performance instrumentation and operability
- Parse untrusted assets/imports in bounded isolated process or worker with no default network; reject excessive dimensions, decode size, zip traversal, graph depth, cycles, malicious HTML/script/active SVG. Explicit time/resource limits. Asset hash + MIME/license record, local paths redacted. A private plugin cannot obtain arbitrary filesystem/shell/network privilege by being an AI tool.
- Fuzz JSON, layout graph, commands and asset parser; isolate native `unsafe`, forbid it in own core unless reviewed separately. Use lockfiles, audit and SBOM at PR/release; enforce no secret logs, no telemetry by default. Hosted SSRF/auth gating per existing QUALITY.md. Errors classified recoverable vs fatal; no dirty-state loss on panic/surface failure.
- Instrument parse/validate, txn, dirty propagation, measure/layout, index, list build, CPU encode, GPU submit/present, export and storage separately; record workload size/affected nodes/backend/viewport/device and build profile. Never use timing-only synthetic pure geometry as renderer throughput. Trace uses fixture names/IDs only, no private designs.
- Recovery: CPU canvas fallback, restart worker from durable revision, safe-mode GPU disable, export portable document on persistence failure, diagnostic bundle only on explicit opt-in. Thread bounds/cancellation and lifecycle tests at every host boundary.
