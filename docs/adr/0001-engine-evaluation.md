# ADR-0001 — engine evaluation and provisional direction
Status: PROPOSED / BLOCKED on comparative benchmark and dependency audit; 2026-12-14. No final engine selection. This PR must not be interpreted as M0 approval.
## M0-01 requirements freeze
Verified 65 reference screen IDs mapped exactly once to 60 backlog packages; 69 component specimens and 72 supplemental scenarios remain visual reference, not production implementation. Alpha M0–M5, beta M6; no change to Cloud Studio or scope. Source of truth docs/production-plan plus V3.1. No direct upstream code imported.
## Pinned upstream evidence
- OpenPencil e3ce9a954c9a9057c633bc6d69e6c0fa872152f1: [root license](https://github.com/open-pencil/open-pencil/blob/e3ce9a954c9a9057c633bc6d69e6c0fa872152f1/LICENSE) MIT; [core manifest](https://github.com/open-pencil/open-pencil/blob/e3ce9a954c9a9057c633bc6d69e6c0fa872152f1/packages/core/package.json) and Vue SDK manifest both 0.19.0-beta.1, MIT. Core exports geometry, text, vector, canvas, layout, I/O and tools. Workspace dependencies include scene graph, CanvasKit, Taffy, DOM/CSS and format adapters. Version is source manifest version, not verified published npm release. Upstream documentation describes cloud as Apache-2.0 separately. Do not equate root MIT with complete dependency clearance. Direct dependency manifest snapshot included; transitive dependencies, WASM, font/assets, bundled notices and vulnerabilities not audited. Beta API/version churn and potential browser-only paths require tests. Documentation: https://openpencil.dev/developers/sdk/getting-started .
- Penpot b836e2d1d2eb2131524a39155c2cf136ecc95493: [license](https://github.com/penpot/penpot/blob/b836e2d1d2eb2131524a39155c2cf136ecc95493/LICENSE) MPL-2.0, file-level obligations on covered files. Plugin/API integration preferred to fork; no code imported; host runtime not tested. https://doc.plugins.penpot.app/ .
- Yoga b38f93241eed496eeceeec049f4f9da6c4b86a86: [license](https://github.com/react/yoga/blob/b38f93241eed496eeceeec049f4f9da6c4b86a86/LICENSE) MIT; layout candidate, not full renderer. Taffy also candidate; actual OpenPencil manifest includes a Taffy workspace package, so confirm selected layout runtime rather than assuming old Yoga architecture.
- Original SVG/Node baseline: no third-party JS dependencies; no proprietary upstream code. Browser test depends on installed Playwright and Chromium (not shipped).
## Provisional architecture
Keep canonical LayoutHero document, stable IDs, revision-aware commands, permission boundary and UI chrome independent of engine. Trial OpenPencil core as first adapter behind layout/render/hit-test/serialize interfaces. Prefer Vue SDK if it materially reduces integration work without bypassing commands; React/Vite remains fallback if using independent adapter. Do not select framework from appearance alone. Map engine IDs and semantics explicitly; no competing mutable source of truth. No full OpenPencil UI fork or duplicated upstream MCP/AI implementation by default. Retain attribution and contribute fixes upstream when practical. Penpot separate host adapter, not core. If engine fails license, semantic fidelity, headless or performance gate, evaluate narrower semantic layout editor with Yoga/Taffy and SVG/DOM, with explicit limitations.
## Evidence matrix (no invented numerical scores)
| Criterion | OpenPencil | Penpot reuse | Original narrow baseline |
|---|---|---|---|
| Root/license manifests | checked; transitive blocked | checked; transitive blocked | original source |
| Editable text/nested layout (20) | not run | not run | text operation only; nested flex not implemented |
| Browser/headless fidelity (20) | not run | not run | derived box match only |
| API/command isolation (20) | source exports observed; bypass checks pending | plugin API documented | atomic text batch in fixture, no auth |
| Persistence/interop (15) | not run | not run | in-memory JSON roundtrip, no actual file import |
| Performance (15) | not run | not run | geometry+SVG timing only, not comparable FPS |
| Maintenance (10) | beta and large deps risk; not scored | host coupling; not scored | high future feature cost; not scored |
No weighted winner until comparable tests exist. No final license clearance.
## Required continuation to unblock
1. On network-enabled development machine verify published versions, fetch pinned commits, lock packages; inspect resolved dependency SBOM, licenses, WASM/fonts/assets, advisories and notices. No production import before clearance.
2. Build common fixture with true nested row/column, fixed/fill/hug, licensed fixed font, wrapped text, 20 frames/500 nodes, 320/390/768 widths. Map canonical stable IDs and operation interface. Install and execute OpenPencil adapter and compare against narrow baseline upgraded to same semantics; verify Penpot plugin feasibility separately, not false headless equivalence.
3. Compare text glyph/line bounds, pixel output with documented tolerance, browser/headless, pan/zoom and hit-test, serialization file round-trip, reversible edits, rejected stale revision, memory and actual browser frame timing. Record versions, hardware and scripts, 100 samples with warmups.
4. Fill weighted rubric, document real gaps, choose engine/framework and fallback, obtain maintainer approval before M1.
## Blocker
Registry DNS EAI_AGAIN prevented dependency installation. GitHub public source metadata was readable through connector, not executable. No third-party engine runtime test, dependency lock, full audit or comparative score completed. M0-01 verified; M0-02 and M0-03 partial; M0-04 provisional, blocked. No production code, release or roadmap status promoted.
