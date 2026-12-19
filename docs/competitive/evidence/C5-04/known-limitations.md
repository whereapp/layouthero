# Known limitations for alpha notes and demo

These limits are part of the current evidence and must be stated in any alpha release notes or demo. Do not describe them as finished features.

## AI and agents

- C3-06 tests use a mock provider and a local authorized HTTP adapter. No paid external LLM endpoint was tested in this evidence run.
- Token cost is reported as `unknown (no price list)` for pilot jobs.
- C3-05 MCP smoke connected Hermes and Claude Code. Codex registered the server but had no live model turn because it was not logged in.
- C3-06 pilot has 6 scoped edits; it is a gate fixture, not a large user trial.

## Import and export

- Figma and Penpot import assessments use synthetic payloads and documented API versions (assessed 2026-12-19). No live vendor API call was made.
- Import losses include prototype interactions, Figma variables/modes approximations, effects/blur/shadows, vectors/boolean operations, Penpot flows/layout grids; see `C4-04/assessment.json`.
- HTML/CSS export is semantic HTML with absolute positioning and a basic responsive media query. It is not pixel parity with the editor canvas.
- React export was parsed and bundled with rolldown (`react` external). It was not installed as a full application and run.
- Out-of-scope for export: unsupported node/layout kinds are rendered as generic elements with warnings; assets are referenced with provenance warnings and are not embedded.

## Quality and delivery bundle

- Text overlap and clipping checks use node geometry, not rendered glyph metrics.
- Screenshots in `C4-03/bundle` come from the supplied fixture screenshot parameter; C4-05 separately captures real Chromium screenshots of exported HTML for the 3 kits.
- C4-03 keyboard checklist and C4-05 human review are unsigned human gates.
- C5-01 manual keyboard/AT audit and 12 consenting-user trial are pending human work.

## Performance and platforms

- C5-03 measured 500/5k/50k (constructed 481/4981/49981) native layout on this host: 100 warm samples plus 10 declared cold processes per size. Cold count is 10, not 100.
- C5-03 browser interaction was measured on a blank project at 1440×900 in Chromium and Firefox; WebKit failed with a protocol error. The matched 500/5k/50k fixture was not loaded in browsers; 768/390 performance was not re-measured; no native macOS/iOS/Android UI target was available. These gaps are explicit in C5-03 report matrix.
- GPU measurement uses an unmatched ~61-node workload; it is not the 500/5k/50k fixture.
- No native macOS/Windows/Linux editor release is claimed.

## Self-host, privacy and cost

- Self-host drill covers static serving of the built app, `/healthz` + Docker healthcheck, security headers and SPA fallback. TLS/reverse-proxy and persistent volumes are out of scope for the local-first app.
- SBOM (CycloneDX 1.5) lists 486 components; 45 npm components have `NOASSERTION` license and need license-audit follow-up.
- M5-03 open items T-03 (SSRF blocklist) and T-12 (`block()` vs `check()`) remain open.
- Job cost counters are usage-only; token cost remains unknown without a price list. K14 commercial validation (partner trials/payment) is not claimed.
