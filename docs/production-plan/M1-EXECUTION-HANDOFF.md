# M1 execution handoff — local vertical slice

Status: ready for implementation planning, **not authorized to start production scaffolding until M0 license/ADR gate is closed**, 2026-12-16. Scope unchanged from MASTER PLAN V3.1. The experimental fixture must not become the document schema or editor by copy/paste.

## Gate checklist before first M1 PR
1. Review exact OpenPencil package/source integrity and 209-component inventory in `benchmarks/m0/openpencil/evidence`; close notice gaps (eight top-level notice files, compiled assets, exact Noto OFL text), document accepted license choices and distribution notices. Exclude unused assets/features wherever viable. Preserve original code AGPL-3.0-only; no full upstream UI fork.
2. Decide whether provisional scoped `pptxgenjs > image-size@2.4.0` override is acceptable, or narrow packaged dependency surface / wait for an upstream fix. Re-run clean lock install, audit and fixture with change. No untrusted imports before dedicated security tests.
3. Run a tiny optional Vue SDK integration proof in the spike: canvas mount/dispose; selected IDs callback; one text operation flows through canonical commands; direct engine edits cannot persist. Record exact package/peer versions, license/SBOM delta and build. If the SDK cannot respect this boundary, select direct core adapter and choose UI separately. No production shared core import from Vue.
4. Review baseline frame budget miss and agree to target incremental updates and profiling, not an unsupported 60 FPS claim. Approve ADR and focused PR; no release tag. The M0 first task remains the only executable work until gates satisfied.

## M1 implementation order and acceptance
| Work package | Deliverable and critical regression |
|---|---|
| M1-01 | Minimal pnpm TypeScript workspace: packages/core, apps/web, packages/renderer, packages/cli only as needed. Pin node/package manager and versions, lockfile, lint/typecheck/unit/build; PR CI clean install and reproducible fixture. No placeholder app screens. |
| M1-02 | Canonical document v1 contract + versioned JSON, schema, synthetic fixtures, migration and size bounds. Tests reject duplicates, missing refs, cycles, nonfinite geometry, ambiguous parent/child, invalid types, unsupported versions; retain backup for migration. |
| M1-03 | Validated atomic command service using expectedRevision/idempotencyKey; actor and permission hook. All-or-nothing transaction, stable IDs, stale conflicts, preview diff, undo/redo as new revision; fuzz valid/invalid batch and history. No model/tool direct writes. |
| M1-04 | Pure projection adapter from document to engine and stable ID mapping, same Node/browser PNG fixtures with .5 px geometry tolerance and explicit visual tolerance; disposed resources, explicit unsupported diagnostic. Core owns source-of-truth. |
| M1-05 | Original V3.1 shell and accessible UI library (theme, project header, five stages, toolbar, layers, inspector, contextual AI hidden until implemented), no dummy navigation. 1440/1280/768/390 layouts, focus and drawer keyboard path. State story tests. |
| M1-06 | Local IndexedDB checkpoints + revision check/two-tab conflict, explicit save/reopen, quota/error recovery export, no plaintext API keys. Tests simulate failure and reload. |
| M1-07 | New project blank, local/no AI onboarding, recent/open/rename/delete and recovery. No account requirement. |
| M1-08 | Canvas create frame, fit, pan/zoom/selection with keyboard tree; preview interactions and commit only through M1-03. Respect locked/hidden ancestors. |
| M1-09 | Layers create text/rectangle/ellipse/frame, edit/reorder/lock/hide, contextual inspector; text IME and keyboard tests; unsupported advanced paths deferred. |
| M1-10 | History, undo/redo, command search and editor keyboard shortcuts; input focus isolation and restoration, conflict handling. |
| M1-11 | Local SDK and CLI init/inspect/apply dry-run/render, same command validation; root isolation, machine-readable errors, no network on default path. |
| M1-12 | Release gate (not public alpha): Playwright new/edit/save/reopen/undo and headless render; clean CI and recovery fixture, no data loss in tested path, manual walk-through, actual evidence artifacts. |

## Interface and ownership seams (design proposal, not frozen public API)
- `core`: `DocumentV1`, versioned serialization, `validate`, `applyBatch`, `previewBatch`, `undo`, `redo`; no DOM, Vue, React, SDK or network import. Document + committed revision are canonical. Error codes according to TECHNICAL.md. Keep stable IDs independent of engine allocation.
- `renderer`: `project(document, viewport) -> scene`, `render(scene, target)`, `hitTest(point, viewport) -> canonicalId`, `measureText`, `exportPNG`, `dispose`. Bounds and visual caches are derived, never written to document without semantic command. Reject unsupported properties explicitly.
- `storage`: `open`, `readRevision`, `commit(expectedRevision, snapshot)`, `list`, `recover`, `exportBackup`. A failure never reports saved. Core may be synchronous; storage transaction crosses revisions only on success. CLI uses sandboxed project paths and identical validation.
- `web`: emits intent, displays preview and diagnostic, commits through core; never calls engine mutators that can change canonical state. V3.1 design stays authoritative, not cloned upstream chrome. Async pending/save states, dark/light, reduced motion and focus. No live AI/MCP provider in M1.
- Environment: local offline after install. CI should test Node and Chromium, lock/fixture drift, script lint/typecheck/test/build. Firefox/WebKit and AT/manual release gates remain M5.

## QA contract / future scale
Keep fixture and audit scripts independent of production. Add realistic Unicode/RTL, small screens and intrinsic text sizing; assert no unexpected clipping. Add 5000-node degradation and memory lifecycle profiler, actual UI input latency, re-render only affected subtree after transactions, cancellation and renderer recovery. Profile GPU and software separately. Set measured thresholds on agreed machine; don't hide misses. Add CI regression artifacts with real outputs, not fictional data or PASS labels. Every PR follows HANDOFF.md; future milestones M2–M9 retain original dependencies and no scope is silently deferred.

## Native engine alternative — M1 remains gated

[ADR-0002](../adr/0002-native-engine-direction.md) and the [native execution plan](../native-engine/EXECUTION.md) propose a different implementation path. This handoff is not a production authorization for either engine path. Complete native M0 evidence, record the owner decision and reconcile the handoff before any production scaffold or implementation.
