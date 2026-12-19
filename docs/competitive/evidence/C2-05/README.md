# C2-05 Evidence — System and Layout Gate (M2)

**Backlog Item:** `C2-05` (`M2-06`, parent `M2`, depends on `C2-04`).
**Stage:** M2 — System and layout gate.
**Status:** Gate evidence run **passed** (`ok: true`, 2026-12-19, branch `m2-01-layout-fill`, commit `19189f4c6f05c99c60069ba88882b9d0ac9f7777`, Chromium 160.0.8195.19).

## 1. Acceptance

- Preserve tokens / IDs / components after archive roundtrip (`.lhproj` pack → unpack → `validateStrict`).
- Change shared variant without drift at 3 widths (visible contract widths 390 / 768 / 1440; 320px stress included at every step).
- 320px stress test (C2-01 fixture at `320`, incl. `Overflow::Horizontal` on `content-col` and `Overflow::Vertical` on fixed-height grid probe; C2-05 320kit pairs).
- Exact canonical diffs (differential full vs incremental recompute, bit-for-bit hash parity, clean revert).

## 2. Gate run — `playwright.mjs`

Run after `pnpm --filter web run build`:

```bash
node docs/competitive/evidence/C2-05/playwright.mjs
```

Result: [`c2-05-gate-report.json`](c2-05-gate-report.json) — `ok: true`; 0 console errors, 0 page errors, 0 failed URLs, 0 external network requests. Screenshots are in `screenshots/`.

### 2.1 Starter kit matrix — 3 kits × 4 contract widths (12 cells, all passed)

| Kit | 320 (`C2-05`) | 390 (`PF21`) | 768 (`PF21`) | 1440 (`PF21`) |
|-----|---------------|--------------|--------------|---------------|
| `kit-saas` | pixels identical before/after import | identical | identical | identical |
| `kit-commerce` | identical | identical | identical | identical |
| `kit-mobile` | identical | identical | identical | identical |

320px before/after captures: `screenshots/c2-05-kit-{saas,commerce,mobile}-320-{before,after}.png` (canvas 320×180). The 390 / 768 / 1440 cells are taken from the verified `PF21` report referenced below.

### 2.2 Archive roundtrip — `.lhproj` export → import

Each kit: create project from starter → export `.lhproj` → import as a new project. For all 3 kits:

| Kit | Pages | Nodes | Tokens | Components | Overrides | Assets (SHA-256) | Canonical document hash equal |
|-----|-------|-------|--------|------------|-----------|------------------|-------------------------------|
| `kit-saas` | 1 | 11 | 6 | 1 (`comp-saas-btn`) | 1 | 1 | yes |
| `kit-commerce` | 1 | 7 | 6 | 1 (`comp-commerce-btn`) | 1 | 1 | yes |
| `kit-mobile` | 1 | 7 | 6 | 1 (`comp-mobile-btn`) | 1 | 1 | yes |

Checked: page IDs, node IDs, token IDs, component IDs, `variant_axes`, instance overrides, asset references and imported asset SHA-256 are identical; normalized documents are deep-equal and have the same canonical SHA-256. Archive sizes/hashes are in the JSON report.

### 2.3 Shared variant change and undo — 4 widths

On each imported project, keyboard-select the instance, change its variant `primary → secondary` via the Inspector `<select>` (`ArrowDown`), capture render hashes at 320/390/768/1440, then undo with `Ctrl+Z` and capture again:

- `secondary` changes the bitmap at 390 / 768 / 1440 for all 3 kits (`changedAtThreeWidths: true`).
- `undo` restores the exact canonical before-import pixel hash at all 4 widths for all 3 kits (`undoRestoredAllWidths: true`).
- Layer-tree node IDs are identical before/after (`nodeIdsIdentical: true`).
- 320px note: for `kit-saas` and `kit-mobile` the CTA sits below the 320×180 crop, so the 320 bitmap does not change; undo still restores the exact hash. `kit-commerce` changes at 320 too. 320px overflow/stress itself is covered by C2-01 and PF21/PF20.

### 2.4 Keyboard-only library flow (`M2-06.02`)

No pointer clicks; all actions use focus + `Enter` / `Tab` / `Control+A` / typing / tree keys; recorded key log is in the report:

1. `Library` tab (`Enter`) → `Components` tab (`Enter`).
2. Add variant axis: focus `Nowa oś`, type `state`; focus `Wartości (po przecinku)`, type `default, disabled`; focus `Domyślna`, type `default`; focus `Dodaj oś wariantów`, press `Enter`. Persisted: axis `state` exists, revision `3 → 4`; matrix summary becomes `SaaSButton: 0 wspieranych kombinacji, 4 niedozwolonych` (expected because existing `tone` rules lack `state`).
3. Invalid update: submit a duplicate axis named `state` with values `x` via `Enter`. Library status renders `role="alert"`: `component comp-saas-btn has duplicate variant axis 'state'`. Document stays unchanged: still 1 `state` axis, revision `4 → 4` after waiting for autosave.
4. Return to instance: `Layers` tab (`Enter`) → focus tree (`role="tree"`) → `End` → `Enter`. Inspector shows `Źródło: SaaSButton · ID: comp-saas-btn · 1 instancji`, variant `primary`.

### 2.5 Results of C2 slices referenced by the gate

The report verifies that these evidence files exist (and, where present, that their `ok` flag is `true`):

| Slice | Evidence | Result |
|-------|----------|--------|
| `C2-01` | `docs/competitive/evidence/C2-01/layout-oracle.expected.json`, `dirty-counts.json`; native `c2_01_...` test | 4-width layout oracle, incremental parity, overflow, undo |
| `C2-02` | `docs/competitive/evidence/C2-02/theme-dtcg-report.json` | tokens/themes, light/dark, cycle rejection, DTCG |
| `C2-03` | `docs/competitive/evidence/C2-03/propagation-diffs.json` | component variants/overrides, ≥10 instance propagation |
| `C2-04` / `M2-06` | `docs/production-plan/evidence/PF20/pf20-report.json` (`ok: true`), `RS07` (`ok: true`), `PF21` (`ok: true`) | 3 kits, 4 breakpoints, missing-asset recovery, safe `.lhproj` archive |
| `DS14` / `M2-06.01` | `docs/production-plan/evidence/DS14/ds14-report.json` (`ok: true`) | component matrix gallery, supported/disallowed combinations, keyboard insert + undo, `state` axis negative |
| `M2-01.03`, `M2-05`, `M2-01-PF02` | README evidence files | 5-width form regression, responsive width preview |

### 2.6 Automated checks (this change)

- `pnpm run typecheck` — 0 errors.
- `pnpm --filter web run build` — OK.
- `vitest`: `components.test.tsx` (DS14 matrix, 4), `designWidths.test.tsx` (PF21, 1), `canvas.wasm.test.ts` (C2-01 oracle), `designAssets.test.tsx` (M2-06 roundtrip), `starterKits.test.ts` — all pass.

## 3. Slices composing the M2 gate

| Slice | Parent | Status | Role in gate |
|-------|--------|--------|--------------|
| `C2-01` | `M2-01` | **Verified** | Responsive semantic layout oracle: fixed/fill/hug, wrap/grid subset, nested min/max/gap, 4 widths, differential full/incremental, overflow diagnostics, undo restoration. |
| `C2-02` | `M2-03` | **Evidence** | Portable design tokens/themes: typed aliases, light/dark, cycle rejection, DTCG subset. |
| `C2-03` | `M2-04` | **Evidence** | Reusable component semantics: 3 groups, variants/overrides, ≥10 instance propagation, override preservation. |
| `C2-04` | `M2-02`, `M2-05` | **Implemented + tested** | 3 curated editable kits (SaaS/Commerce/Mobile), real nodes, attribution, 4 breakpoints, missing-asset recovery, safe `.lhproj` archive. |
| `M2-06` | `M2-05` | **Gate passed (evidence)** | Layout and library gate: archive roundtrip, 3×4 width matrix, variant change/undo without drift, keyboard-only library flow with rejected invalid update. |

## 4. Gate result

M2 system/layout gate satisfied by [`c2-05-gate-report.json`](c2-05-gate-report.json):
- `.lhproj` roundtrip preserves canonical document, page/node/token/component IDs, variant axes, overrides and assets for all 3 starter kits.
- 3 kits × 4 contract widths (320/390/768/1440) render pixel-identically before/after import.
- Shared variant change propagates without drift at 390/768/1440 and undo restores exact canonical pixels at all 4 widths with identical node IDs.
- Keyboard-only flow adds a variant axis, rejects a duplicate-axis update with `role="alert"` and no document/revision change, and returns to the instance with focus in the Inspector.
- 320px stress and overflow diagnostics come from C2-01/PF21; remaining C2-01…04 results are linked above.

## Known limitations (C2-01 wrap/grid subset, carried into gate)

- `Wrap`: horizontal line-breaking only (no `align-content`, no column wrap; Hug-width Wrap stays one line).
- `Grid`: uniform row-major grid `1..=12` equal tracks (no spans, named areas, `auto-fit`).
- Spacing token binding overrides only main `gap`; `row_gap` remains authored.
- At 320px the canvas crop (320×180) can hide the CTA button in `kit-saas` / `kit-mobile`; the document change is still applied and undo restores the exact hash, but the variant-color change is asserted on the 3 visible contract widths.
