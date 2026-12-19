# AI17 Evidence — Weryfikacja implementacji (implementation verification)

- **Card:** AI17 · M9-02 · P1 · Później · **Wymaga:** AI15, AI16
- **Base SHA:** `55065c7` (AI16 committed on top of `1c6f46b`)
- **Scope implemented:** `verifyImplementation` in `@layouthero/platform` compares implementation RGBA renders against a pinned design revision (`pinned_revision` must equal `document.manifest.revision`). Before any pixel diff, it collects required fonts from design text layers and checks that every required font is loaded/not unavailable and that animations are settled; otherwise the width is `unreliable` with `FONT_UNAVAILABLE` / `ANIMATIONS_NOT_SETTLED` and no diff is reported. Reliable widths are compared with the existing `compareRgba` helper (default channel tolerance 16, `maxDiffPct: 0` so every changed pixel beyond tolerance is flagged). Changed pixels are localized to design component regions (derived from leaf/component nodes or optional `component_regions`) by containing/nearest region, so the report lists the width and component.
- **Files:**
  - `packages/platform/src/implementationVerification.ts`
  - `packages/platform/src/index.ts`
  - `packages/platform/src/ai17.test.ts`

## Test inputs (synthetic, no network, no real renderer)

- Document `doc-ai17` revision `7` pinned, page `page-1`, root frame `screen` (1440×600 white) with:
  - `header` rect `{x:24,y:24,w:400,h:48}` rgb(15,23,42)
  - `card` rect `{x:24,y:96,w:400,h:120}` rgb(226,232,240)
  - `cta-button` rect `{x:24,y:240,w:160,h:48}` rgb(29,78,216)
  - `heading` text `{x:24,y:312,w:400,h:32}` font `inter-regular-4.0`
- Deterministic RGBA fixture renderer fills solid node boxes on white canvas. Reference captures render the document unchanged; implementation capture at width `768` shifts only `cta-button` by `dx: +8 px`. Widths checked: `390`, `768`, `1440` (height 600), fonts `loaded: ["inter-regular-4.0"]`, `animations.settled: true`.
- Negative fixture: same document with heading `font_id: "brand-display-9.0"`; capture fonts `loaded: ["inter-regular-4.0"]`, `unavailable: ["brand-display-9.0"]`.

## Odbiór — expected vs actual

**Expected:** introduce an 8 px offset only at 768; the report indicates the width and component.

**Actual (`AI17 — reports an 8 px offset only at 768 with the width and component`):**
- `ok: true`; report `schema: "layouthero.implementation-verification.v1"`, `pinned_revision: 7`, `required_fonts: ["inter-regular-4.0"]`, `widths_checked: [390,768,1440]`, `reliable: true`, `verified: false`, `status: "differences_detected"`.
- Width 390: `status: "match"`, `changed_pixels: 0`, `diffPixels: 0/234000`, `differences: []`.
- Width 768: `status: "diff"`, `changed_pixels: 768`, `diffPixels: 768/460800` (`diffPct: 0.166666...`), `maxChannelDelta: 226`, `withinTolerance: false`, `changed_bounds: { x: 24, y: 240, width: 168, height: 48 }`; `differences: [{ width: 768, component_id: "cta-button", node_id: "cta-button", changed_pixels: 768, changed_bounds: { x: 24, y: 240, width: 168, height: 48 }, diff_pct: 0.1666... }]`.
- Width 1440: `status: "match"`, `changed_pixels: 0`, `diffPixels: 0/864000`, `differences: []`.
- `summary: { total_widths: 3, matched_widths: 2, widths_with_differences: 1, unreliable_widths: 0, differing_components: [{ width: 768, component_id: "cta-button", node_id: "cta-button", changed_pixels: 768 }] }`.
- Deterministic JSON artifact written by the test when `AI17_ARTIFACT_DIR` is set (`/tmp/ai17-artifact/verification-report.json` during this run; key values above match the file).

## Próba negatywna — expected vs actual

**Expected:** an unavailable font means an unreliable comparison.

**Actual (`AI17 — marks the comparison unreliable when a required font is unavailable`):**
- `ok: true`; report `reliable: false`, `verified: false`, `status: "unreliable"`, `required_fonts` contains `"brand-display-9.0"`, `summary.unreliable_widths: 2`.
- Width 768 result: `status: "unreliable"`, `reliable: false`, `diff: null`, `changed_pixels: 0`, `unreliability_reasons: [{ code: "FONT_UNAVAILABLE", font_id: "brand-display-9.0", message: 'Required font "brand-display-9.0" is unavailable at width 768; comparison is unreliable.' }]`. No passing or diff result is claimed even though the RGBA buffers are identical.

Additional guard (`AI17 — refuses to compare against a different revision than the pinned one`):
- `pinned_revision: 8` with document revision `7` → `ok: false`, `error.code: "PINNED_REVISION_MISMATCH"`.

## Commands run and real output

```
$ pnpm --filter @layouthero/platform lint
> tsc --noEmit
(exit 0)

$ AI17_ARTIFACT_DIR=/tmp/ai17-artifact pnpm --filter @layouthero/platform test -- src/ai17.test.ts
 ✓ src/ai17.test.ts (3 tests) 459ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

CI artifact file produced at `/tmp/ai17-artifact/verification-report.json` (`schema`, `pinned_revision`, per-width `diff` and `differences`, `summary` as quoted above).

## Limitations and open gates

- **CI artifact upload is OPEN:** the report is a deterministic JSON artifact and the test writes it when `AI17_ARTIFACT_DIR` is set, but no CI workflow job/upload has been run or verified in this environment. A real CI artifact link is not claimed.
- Tests use a deterministic in-memory RGBA fixture renderer and synthetic captures, not the real browser/native renderer or a live implementation page; integration with a real screenshot pipeline and the AI15/AI16 outputs is OPEN.
- Font availability and animation settlement are caller-supplied reports; the module does not load fonts (`document.fonts.ready`) or run a browser wait for animations itself (OPEN).
- Component regions are derived from document geometry (leaf/component nodes) or supplied by the caller; rotated/scaled/overflowing components and visual inspection of the changed pixels remain OPEN.
