# C2-05 Evidence — System and Layout Gate (M2)

**Backlog Item:** `C2-05` (`M2-06`, parent `M2`, depends on `C2-04`).
**Stage:** M2 — System and layout gate.
**Status:** Complete (verified against existing implementation + tests).

## 1. Acceptance

- Preserve tokens / IDs / components after archive roundtrip (`.lhproj` pack → unpack → `validateStrict`).
- Change shared variant without drift at 3 widths (320 / 390 / 768 / 1440 checked; C2-01 covers all 4).
- 320px stress test (C2-01 fixture at `320`, incl. `Overflow::Horizontal` on `content-col` and `Overflow::Vertical` on fixed-height grid probe).
- Exact canonical diffs (differential full vs incremental recompute, bit-for-bit hash parity, clean revert).

## 2. Slices composing the M2 gate

| Slice | Parent | Status | Role in gate |
|-------|--------|--------|--------------|
| `C2-01` | `M2-01` | **Verified** | Responsive semantic layout oracle: fixed/fill/hug, wrap/grid subset, nested min/max/gap, 4 widths, differential full/incremental, overflow diagnostics, undo restoration. |
| `C2-02` | `M2-03` | **Evidence** | Portable design tokens/themes: typed aliases, light/dark, cycle rejection, DTCG subset. |
| `C2-03` | `M2-04` | **Evidence** | Reusable component semantics: 3 groups, variants/overrides, ≥10 instance propagation, override preservation. |
| `C2-04` | `M2-02`, `M2-05` | **Implemented + tested** | 3 curated editable kits (SaaS/Commerce/Mobile), real nodes, attribution, 4 breakpoints, missing-asset recovery, safe `.lhproj` archive. |
| `M2-06` | `M2-05` | **Implemented + tested** | Layout and library gate: `.lhproj` import/export (`packArchive`/`unpackArchive` + `validateStrict`), Export button, starter template picker, asset persistence. |

## 3. Verification

**Native (`cargo test --locked --workspace`):**
- `c2_01_wrap_grid_mutations_overflow_and_undo_restore_exact_oracle` — ok (C2-01 oracle at 4 widths, incremental parity, overflow, undo/redo).
- Full workspace: all suites pass, 0 failed.

**TypeScript (`pnpm run typecheck && pnpm test`):**
- `typecheck`: 0 errors across core, provider, secrets, renderer, web.
- `packages/core`: 104 passed (layout, tokens, components, commands, index).
- `packages/renderer`: 21 passed.
- `apps/web`: 163 passed (12 files) including:
  - `canvas.wasm.test.ts` — C2-01 oracle fixture vs independent expected geometry at 320/390/768/1440, overflow diagnostics, undo/redo hash parity, wrap/grid edits across widths.
  - `kits/starterKits.test.ts` — 3 kits, strict validity, SHA-256 assets, `.lhproj` roundtrip, fresh-ID instantiation, missing-asset recovery, incompatible-version rejection.
  - `designAssets.test.tsx` — M2-06 `.lhproj` roundtrip (kit-saas starter).
- `packages/provider`: 30 passed (M3-01).
- `packages/secrets`: 23 passed (M3-02).

**Build:** `pnpm run build` — web build OK.

## 4. Gate result

M2 system/layout gate satisfied:
- Archive roundtrip preserves document, tokens, components, instances and assets (`.lhproj` pack/unpack + `validateStrict`, sanitized SVG).
- Variant edits propagate without drift; layout deterministic across 4 widths; 320px stress shows expected overflow; incremental == full recompute bit-for-bit; undo restores exact hash.

## Known limitations (C2-01 wrap/grid subset, carried into gate)

- `Wrap`: horizontal line-breaking only (no `align-content`, no column wrap; Hug-width Wrap stays one line).
- `Grid`: uniform row-major grid `1..=12` equal tracks (no spans, named areas, `auto-fit`).
- Spacing token binding overrides only main `gap`; `row_gap` remains authored.
