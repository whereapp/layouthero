# ADR-0001 — engine evaluation and preferred direction
Status: **preferred candidate selected for M1 preparation; production gate OPEN / not approved for production dependency adoption**. Updated 2026-12-16. Supersedes the 2026-12-14 DNS-blocked assessment while preserving original baseline results.

## Requirements and original baseline
M0-01: 65 reference screen IDs mapped exactly once to 60 backlog packages; 69 component specimens / 72 scenarios are visual specifications, not shipped features. Alpha remains M0–M5, beta M6; Cloud Studio V3.1, local-first, original work under the then-current MIT terms, optional AI. The original dependency-free Node/SVG spike remains under `benchmarks/m0` and its limitations remain valid.

## Decision and pinned evidence
- First choice: OpenPencil **core 0.19.0-beta.1**, scene graph, CanvasKit and Taffy behind narrow adapters. All 16 installed `@open-pencil/*` packages pinned to that beta rather than mixed nightlies, `package-lock.json` locks full tree. Previously reviewed upstream source commit `e3ce9a954c9a9057c633bc6d69e6c0fa872152f1`; root MIT and source manifests checked, but published package-to-commit provenance was not independently authenticated. npm package version and integrity are independently verified by install and lock. Stable 0.18.0 is published but not benchmarked. Do not claim latest/best or import full upstream app.
- LayoutHero canonical document and command layer own stable IDs and revisions. Engine IDs and derived geometry are projection only; UI, CLI, MCP, AI must not mutate engine directly. Build fresh projection from a validated document; subsequently optimize incrementally only when parity tests prove equivalence. Command authority stays independent of framework/provider.
- UI framework: Vue 3 + Vite + TypeScript is the preferred trial because the optional OpenPencil Vue SDK has useful canvas/controls primitives at matching beta (npm metadata verified); the SDK itself was not installed or tested and must pass command-boundary and license checks before adoption. Keep UI original V3.1. If direct core adapter with framework-independent shell is preferable, reassess React/Vite; no framework dependency in core. Vite 8.4.4 tested for standalone spike browser bundle, not locked production framework version.
- Fallback: original semantic Node geometry + browser CSS flex / SVG/DOM projection for a narrower editable layout editor, without advanced vector promises. Same canonical document contract. Penpot at `b836e2d1d2eb2131524a39155c2cf136ecc95493` root MPL-2.0; use separate official host adapter, not core fork. Yoga `b38f93241eed496eeceeec049f4f9da6c4b86a86` MIT root; alternate layout engine, no full renderer. Penpot/Yoga not executed as equivalent candidate engines and not numerically ranked.

## Measured candidate (synthetic, after mitigation)
Source and reproducible commands: `benchmarks/m0/openpencil/README.md`. Node 24.24.0, npm 11.21.3, Linux x64, Xeon Platinum 8573C, 9 logical CPUs, ~10.45 GB reported system RAM. Chromium 158.0.8127.0 software renderer. Inter Regular identical bundled font. No external requests observed in browser case.

| width | actual canonical nodes | max geometry delta Node reference / CSS / engine | native hits | layout+geometry p95 (candidate) | p95 original geometry | single PNG export |
|---|---:|---:|---:|---:|---:|---:|
| 320 | 500 | 0 px | 120 | 6.893 ms | 0.988 ms | 1085 ms |
| 390 | 500 | 0 px | 120 | 4.215 ms | 0.907 ms | 843 ms |
| 768 | 500 | 0 px | 120 | 3.532 ms | 0.658 ms | 1486 ms |

All three PNG exports byte-pixel equivalent after RGBA decoding, 0 divergent pixels, exact image dimensions for browser versus Node software CanvasKit. 100 warm layout samples per width, 360 native rectangle midpoint hit checks. Browser 100 pan/zoom samples, viewport 1440×900, 500 nodes drawn / 0 culled, p95 rAF interval 16.8 ms, p95 CPU draw+flush 18.5 ms. **Target ~16.7 ms not strictly met**, no GPU/FPS guarantee. At 5000 nodes and width 390: initial projection/layout 285.74 ms; p95 cached layout and geometry 43.802 ms, canonical synthetic edit clone/validate 19.368 ms (20 samples). Scale requires incremental layout/rendering and culling. RSS before/after ~217.5/315.5 MB (not retained-memory isolation). No production UI input latency, no cross-browser claims.

Verified: nested row/column, fixed boxes, fill-width and hug-height containers, actual Inter text wrapping in raster, JSON disk roundtrip, canonical stable ID mapping, edit/explicit inverse/redo, rejected stale and invalid partial batch, and projection of edited content. Not verified: intrinsic hug text, general layout constraints, rich text/IME/RTL, per-glyph independent renderer parity, graph mutation prevention in application, real undo history/permissions/idempotency, native file interop, GPU or full browser/device matrix.

## Security + licensing gate
npm audit initially flagged 3 high-severity affected package entries (`image-size@1.2.1` transitive via `pptxgenjs@4.0.1` and `@open-pencil/core`). Advisories GHSA-5p2g-fcmc-qvqq and GHSA-w3rx-r6r6-pgpr. A **scoped override** to `image-size@2.4.0` resolved the vulnerable package entry; clean install showed only 2.4.0, `npm audit` exit 0 with zero reported vulnerabilities on 2026-12-16. Full fixture rebuilt/retested. A synthetic PNG-dimension and in-memory PPTX ZIP smoke passed. The override crosses the upstream declared major version range: not comprehensive compatibility, do not enable PPTX/import paths based on it. Track upstream fix; retain scoped pin and regression or remove relevant dependency/feature. Audit is point-in-time registry evidence, not proof of security; before untrusted imports, sandbox parsing, size/time caps and independent security tests remain required.

Full package-lock SBOM: 209 components, 182 installed on this host; declared licenses present for all 209. MIT predominant; Apache, BSD, ISC, PSF, CC0, dual EPL/GPL and MIT/GPL selections, MPL for lightningcss tooling, other combined expressions recorded. This is metadata inventory, not a legal opinion: review actual texts and chosen dual-license options. Eight installed entries have no detected top-level notice file (listed in inventory-summary.json), so resolve source/license evidence. Root core/taffy notices and CanvasKit/Taffy compiled notices present; Inter full OFL text present; font asset hashes and WASM hashes recorded. NotoNaskhArabic font metadata identifies OFL 1.1 but a separate full matching notice is absent from asset folder; source exact notice before redistribution or omit that asset in a tested configuration. Bundled asset provenance / all native third-party notices, package/source correspondence and distribution obligations still require human review. Follow [current licensing](../../LICENSING.md) for original work; don't redistribute upstream build from spike. No copied upstream source/binaries included in Git. Production dependency adoption remains blocked until notice and risk review.

## Evidence-weighted rubric (not a universal product ranking)
Each category awards points only for stated, demonstrated subchecks; open/partial checks count zero. License is a hard gate, not a points adjustment. Comparable original geometry per width measured; not a production competing renderer, so no misleading aggregate ranking.

| Criterion | Evidence points | What is missing |
|---|---:|---|
| Editable text/nested layout (20) | 15 | 10 nested fixed/fill/hug-container geometry + 5 actual text wrapping and projected edit; 5 intrinsic rich text not tested |
| Headless/browser fidelity (20) | 15 | 15 three-width same-engine exact RGBA; 5 independent glyph/other browser/GPU parity not tested |
| Command/API isolation (20) | 10 | 5 stable mapping + 5 stale/atomic batch; 10 production command boundary/history/auth not demonstrated |
| Persistence/interop (15) | 10 | 5 local JSON roundtrip + 5 actual PNG export; 5 native import/export not tested |
| Performance (15) | 10 | 5 warm 500-node layout below 16.7 ms + 5 measured 5k stress; 5 frame budget not met |
| Maintenance (10) | 5 | 3 pinned reproducible install + 2 audit/mitigation smoke; 5 beta upgrade/SDK compatibility not proven |
| Total | **65/100 evidence coverage points** | Conservative checklist, not weighted performance superiority |

The most promising tested implementation is OpenPencil core because it already provides actual text/renderer/layout/scene graph and met the narrow geometry/rendering proof. Original semantic fallback is much faster at calculating the constrained geometry but not comparable at feature completeness. Penpot is separate-interop candidate, not an engine benchmark. No full selection clearance until hard gate closes.

## Status / blocking decisions
- M0-01 done (requirements mapping); M0-02 partial: pinned tree, SBOM, vulnerability evidence done; compiled/font/source notice review and scoped override approval open.
- M0-03 narrow fixture passes all three widths and two hosts; performance target misses slightly, 5k stress measured. Production-grade glyph, UI, native interop, and host tests remain explicit later gates; no headless equivalence claim for Penpot.
- M0-04 preferred engineering direction and fallback documented, maintainer review requested. No production scaffold or main merge; follow [M1 execution handoff](../production-plan/M1-EXECUTION-HANDOFF.md) after M0 license/decision gate closes. Portfolio milestones remain planned.

## Follow-up proposal (2026-12-16)

[ADR-0002: native engine direction](0002-native-engine-direction.md) is an alternative under review. This ADR and original measurement evidence are preserved; they are not silently superseded. No production engine is approved by the follow-up proposal.
