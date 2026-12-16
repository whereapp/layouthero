# M0 — OpenPencil candidate vs original semantic baseline (experimental)

2026-12-16. This is a bounded **synthetic engineering spike**, not a production editor, public API, approved file schema, or license clearance. The prior baseline remains in the parent directory. See the [ADR](../../../docs/adr/0001-engine-evaluation.md) and [M1 handoff](../../../docs/production-plan/M1-EXECUTION-HANDOFF.md).

## Reproduce
Node 24.24.0, npm 11.21.3; Python 3.12 with the pinned test dependencies; Linux x64 and a compatible Chromium. Use an isolated test environment; never open untrusted documents with this spike. No AI, account, or external network needed at runtime after install.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test                    # synthetic disk roundtrip, commands, geometry, native hit-test, PNG exports, 5k stress, mitigation smoke
npm run build                # local Vite browser fixture, no application UI
python -m pip install -r requirements-test.txt
CHROMIUM_PATH=/path/to/chromium npm run browser
npm run inventory
npm sbom --sbom-format=cyclonedx --package-lock-only > artifacts/sbom.json
npm audit --json > artifacts/audit.json
```

The measured browser was Chromium 158.0.8127.0 from the separately installed `@sparticuz/chromium@158.0.1` test runtime, because the system Chromium executable was missing. Browser tests use local HTTP, deny external requests, and browser software canvas; trusted fixture only. Do not copy the default Playwright launch behavior into a production import service. `dist` and downloaded dependencies, fonts, and WASM are ignored; **do not redistribute this build before the notice/license gate is satisfied**. Vite build succeeds with Node-module externalization and large-chunk warnings. No full-browser compatibility, GPU performance, or install on another OS demonstrated.

## Benchmark protocol
- 20 frames × 25 real canonical fixture nodes (500), nested row/column, padding/gap, fixed and fill width, fixed text boxes and hug-height containers. Source document independent of OpenPencil. Projection allocates engine IDs and maps them to canonical IDs; fixture IDs remain stable across reload. `fixture.mjs` supports this subset only. No intrinsic `hug` text, arbitrary flex shrink, RTL/complex scripts, vectors, transforms, native format roundtrip, or production command/authorization coverage.
- 320, 390, 768 CSS pixel widths; exact geometry reference via original pure Node algorithm and independent CSS flex; tolerance 0.5 CSS px. Inter Regular is bundled in the lock-pinned package and the SHA-256 is recorded. Browser and Node CanvasKit offscreen PNG exports compared as RGBA, pass threshold ≤1% of pixels with any channel delta >8 and identical dimensions. This is same engine/software across two hosts, not independent glyph-renderer equivalence.
- 100 measured warm-layout geometry samples (10 warmups); baseline geometry and already-projected OpenPencil geometry (not comparable full engine throughput); one PNG export per width, includes font/render preparation. Each width checks 120 rectangle midpoints against original zoom-transformed hit test and native `hitTestDeep`. JSON disk read/write, reproject edited text, explicit inverse/redo, failed/stale atomic batch; not an actual history stack or UI input test.
- Browser runs 100 rAF intervals + render/flush CPU durations after 12 warmups, 1440×900 software canvas, ~0.22 zoom, 500 nodes visible, 0 culled. p95 intervals reflect headless host scheduling; no universal FPS claim. Stress at 5k uses 20 measured cached-layout and clone/validate samples (5 warmups), RSS snapshots, no 5k raster or GPU FPS.
- `mitigation-check.mjs` reads a synthetic PNG with patched image-size and creates an in-memory PPTX ZIP smoke; does not claim complete PPTX support or compatibility. Pre/post npm audit recorded; no permanent security guarantee.

## Recorded evidence
`evidence/` contains the exact measured JSON, audit before/after, full lockfile SBOM, declared-license inventory with notice hashes, inventory summary and mitigation smoke. No binary upstream assets are checked in. Clean `npm ci --ignore-scripts --no-audit --no-fund` succeeded on the final lock in a fresh directory. Source/package version match to earlier pinned Git commit not cryptographically attested here; package tarball integrity is lock-pinned.

Reproduce and review every open gate in the ADR before importing the engine into production. UI/UX remains the independent LayoutHero V3.1 design.
