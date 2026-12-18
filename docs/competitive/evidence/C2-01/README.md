# C2-01 Evidence — Responsive Semantic Layout Oracle

- **Backlog Item:** `C2-01` (`M2-01`) — Owned fixed/fill/hug, `wrap`/`grid` subset, nested min/max/gap/row_gap/padding, alignment (`start`/`center`/`end`/`justify`); 4 widths (`320`, `390`, `768`, `1440`), differential full/incremental, overflow diagnostics, and undo restoration.
- **Schema Scope (`wrap` / `grid`):** `Layout` in `lh-core` and `@layouthero/core` supports `none`, `row`, `column`, `wrap` (`gap`, `row_gap`, `padding`, `align`), and `grid` (`columns: 1..=12`, `gap`, `row_gap`, `padding`, `align`). Out-of-range grid column counts (`0`, `> 12`) and negative gaps are rejected by strict validation (`lh-core::validate`, `validateLayoutInput`).
- **Deliverables:**
  - Fixture (`24` nodes): [`layout-oracle-fixture.json`](./layout-oracle-fixture.json)
  - Independent expected oracle (hand-derived geometry, overflow, and incremental edit deltas): [`layout-oracle.expected.json`](./layout-oracle.expected.json)
  - Engine multi-width output (`320`, `390`, `768`, `1440`, verified against `layout-oracle.expected.json` within `0.01` CSS px): [`layout-oracle.json`](./layout-oracle.json)
  - Differential full vs incremental dirty counts, revert checks, and overflow report: [`dirty-counts.json`](./dirty-counts.json)
- **Measures:** `K01`, `K07`

## 1. Fixture Architecture (`24` Nodes)

- `root` (`Column`, `Fill`/`Hug`, `gap: 16`):
  - `header-row` (`Row`, `Fill`/`Fixed`, `padding: 8/12`, `align: Justify`): `logo` (`Fixed`) + `nav-fill` (`Row`, `Fill`/`Hug`, `min: [60, 24]`, `max: [600, 48]`, `align: End`) -> `nav-item`.
  - `body-row` (`Row`, `Fill`/`Hug`, `padding: 8`, `gap: 16`): `sidebar-col` (`Column`, `Fixed 120`/`Hug`, `align: Center`, `side-a`, `side-b`) + `content-col` (`Column`, `Fill`/`Hug`, `card-1` `Fill` + `overflow-probe` `Fixed 260` causing `Overflow::Horizontal` at `320`/`390` and `Overflow::None` at `768`/`1440`).
  - `wrap-section` (`Wrap`, `Fill`/`Hug`, `padding: 8/12`, `gap: 12`, `row_gap: 10`): `wrap-chip-1` (`min_w: 160` clamping `140 -> 160`), `wrap-chip-2` (`max_w: 160` clamping `200 -> 160`, height `32`), `wrap-chip-3` (`160`), `wrap-chip-4` (`Fill`, `min: [160, 28]`, `max: [300, 100]`), breaking into `4 / 2 / 1 / 1` lines at `320 / 390 / 768 / 1440`.
  - `grid-section` (`Grid`, `columns: 2`, `padding: 10/8`, `gap: 16`, `row_gap: 12`, `align: Justify`):
    - `grid-card-1` (`Column`, `Fill`/`Hug`, `padding: 8`) -> `grid-card-1-tags` (`Wrap`, `Fill`/`Hug`, `padding: 4`, `gap: 8`, `row_gap: 6`) -> `tag-a`, `tag-b` (`70×20`, wrapping into 2 lines at `320` and 1 line at `390/768/1440`),
    - `grid-card-2` (`Fill`/`Fixed`, `min: [80, 44]`, `max: [250, 100]`),
    - `grid-card-3` (`Fixed`/`Fixed`, `min_h: 36` clamping `30 -> 36`).

## 2. Independent Oracle & Differential Verification

Generated and checked via `cargo run --locked --offline -p lh-adapter --example c2_01_oracle` and verified with `lh-cli --json inspect docs/competitive/evidence/C2-01/layout-oracle-fixture.json` (`"ok": true`). Engine output in `layout-oracle.json` is not treated as self-confirming: every node's `(x, y, width, height)` and `overflow` is asserted against the independent calculations in `layout-oracle.expected.json`.

| Width | Total Nodes | Expected Match | Full Affected | Clean Inc | `side-a` Inc (`4/24`) | `tag-a` Wrap-in-Grid Inc | Hash Changed & Differential Match | Overflow Detected (Base / Fixed-Grid Probe) |
|---:|---:|:---:|---:|---:|---:|---:|:---:|---|
| `320` | `24` | `24/24` | `24` | `0` | `4` | `5` | `true` | `horizontal: ["content-col"]` / `Vertical` |
| `390` | `24` | `24/24` | `24` | `0` | `4` | `7` | `true` | `horizontal: ["content-col"]` / `Vertical` |
| `768` | `24` | `24/24` | `24` | `0` | `4` | `6` | `true` | none (`0`) / `Vertical` |
| `1440` | `24` | `24/24` | `24` | `0` | `4` | `6` | `true` | none (`0`) / `Vertical` |

- **Actually-modified incremental edits:**
  - `side-a` (`width: 80 -> 64` inside `sidebar-col`): changes `fullHash`, affects `4/24` nodes, matches a fresh full recompute bit-for-bit, and reverts cleanly back to `fullHash`.
  - `tag-a` (`width: 70 -> 100` inside `grid-card-1-tags` Wrap-in-Column-in-Grid with non-zero padding): changes `fullHash` at all 4 widths, triggers a 1->2 line wrap break at `390` px (`grid-card-1-tags.height: 28 -> 54`, `grid-card-3.y: 368 -> 394`, `root.height: 414 -> 440`), skips `header-row`, `body-row`, and `wrap-section` (`5–7/24` affected), matches fresh full recompute, and reverts cleanly to `fullHash`.

## 3. Implementation, Undo & Known Limitations

- **Rust (`lh-core`, `lh-layout`, `lh-adapter`, `lh-commands`, `lh-cli`):**
  - `lh-adapter::tests::c2_01_fixture_matches_independent_expected_oracle_incremental_and_overflow` verifies all 24 nodes across 4 widths against `layout-oracle.expected.json`, differential `tag-a` incremental parity, and `Overflow::Vertical`.
  - `benchmarks/native/cli/tests/c2_01_undo.rs` exercises `lh_commands::DocumentStore` (`UpdateNode`, `SetLayout` on `wrap-section`/`grid-section`, invalid `columns: 0` rejection, `Overflow::Both` at `320` and `Overflow::Vertical` at `390`, `undo`/`redo`) and checks exact `run_responsive_oracle` hash parity across all 4 widths.
- **TypeScript & Web UI (`@layouthero/core`, `apps/web`):**
  - `apps/web/src/canvas/canvas.wasm.test.ts` projects `layout-oracle-fixture.json` via real `lh_adapter.wasm`, verifies all 24 nodes at `320/390/768/1440` against `layout-oracle.expected.json`, checks `analyzeNodeLayoutDiagnostics` overflow (`OVERFLOW_HORIZONTAL` at `320/390`, `OVERFLOW_VERTICAL` on fixed-height grid probe), and verifies `undo`/`redo` hash parity.
  - `packages/core/src/commands.test.ts` and `apps/web/src/canvas/canvas.test.tsx` cover `SetLayout` (`row`/`column`/`wrap`/`grid`), sizing `min`/`max` validation, Screen 20 Inspector controls (`row_gap`, `columns 1..12`), and undo/redo.
- **Known Limitations (current `wrap`/`grid` subset):**
  - `Wrap` is horizontal line-breaking only (no `align-content`, no column wrap; a `Hug`-width `Wrap` stays on one line).
  - `Grid` is a uniform row-major grid of `1..=12` equal tracks (no column/row spans, named areas, or `auto-fit`).
  - Spacing token binding overrides only main `gap`; `row_gap` remains authored.
