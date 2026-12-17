# C2-03 Evidence — Reusable Component Semantics

- **Backlog Item:** `C2-03` — 3 original component groups with variants and overrides; master/token edit updates >=10 instances, overrides preserved, dependencies shown.
- **Deliverables:** Component fixtures ([`component-fixtures.json`](./component-fixtures.json)), Propagation & dependency diffs ([`propagation-diffs.json`](./propagation-diffs.json)), Rust + TypeScript + WASM unit/integration tests.
- **Measures:** `K01`, `K08`

## 1. Fixture Overview ([`component-fixtures.json`](./component-fixtures.json))

- Validated via `cargo run --locked --offline -p lh-cli -- --json inspect docs/competitive/evidence/C2-03/component-fixtures.json` (`{"ok":true,...}`).
- Contains **3 original component groups**, **10 variant combinations** (`missing_variant_combination` count = 0), and **12 instances** (`>= 10`) distributed across 2 pages (`page-dashboard`: 8 instances, `page-settings`: 4 instances):
  1. **`Navigation` (`comp-nav-item` / `NavItem`):** 2 axes (`state`: `default|active`, `density`: `cozy|compact`), 4 variant rules, 4 instances (`inst-nav-1`..`inst-nav-4`).
  2. **`Actions` (`comp-action-btn` / `ActionButton`):** 2 axes (`tone`: `primary|secondary`, `state`: `default|disabled`), 4 variant rules, 4 instances (`inst-btn-1`..`inst-btn-4`).
  3. **`Data Display` (`comp-metric-card` / `MetricCard`):** 1 axis (`emphasis`: `standard|highlighted`), 2 variant rules, 4 instances (`inst-card-1`..`inst-card-4`).

## 2. Propagation, Override Preservation, & Dependency Graph ([`propagation-diffs.json`](./propagation-diffs.json))

Generated directly via `@layouthero/core`'s `DocumentStore`, `previewBatch`, `applyBatch`, `documentDependencyGraph`, and `resolveInstance`:

- **Shared Token Propagation (`>= 10` instances):**
  - Updating `tok-type-label` (`font_size: 14 -> 16`) emits `affected_instance_ids` covering all **12 instances** across all 3 component groups while keeping every instance's local `text.characters` and `paint` overrides intact.
- **Master Component Edit Propagation:**
  - Updating `comp-action-btn` (`btn-label.text`) and `comp-nav-item` (`nav-badge.paint`) propagates to inheriting instances (`inst-nav-2`, `inst-nav-3`) while preserving `active`-variant badge paint on `inst-nav-1`/`inst-nav-4` and overridden labels on `inst-btn-1`..`inst-btn-4`.
- **Artwork Dark Theme Propagation & Override Preservation:**
  - Switching `artwork_theme` from `light` to `dark` updates 7 theme-bound inheriting instances (e.g., `inst-card-2` adopts `{r:24, g:27, b:37, a:255}`), while `inst-card-4` preserves its local `paint` override `{r:254, g:243, b:199, a:255}` and `inst-nav-4` preserves both its local `paint` override and `nav-badge.visible: false`.
- **Dependency Graph:**
  - `dependencyGraph.components`, `tokens_to_components`, `tokens_to_instances`, `usageSummary` (with per-page counts), and `PreviewDiff.dependency_counts` report exact component/token/instance dependencies.

## 3. Verification Summary

Verified after final edits via `cargo fmt --all && cargo build --locked --target wasm32-unknown-unknown -p lh-adapter --release --offline && pnpm run typecheck && pnpm test && cargo test --locked --workspace --offline`:

- `pnpm run typecheck`: passed (`@layouthero/core`, `@layouthero/renderer`, `web`).
- `pnpm test`:
  - `packages/core`: `59 passed` across `4` files (`components.test.ts`: `4`, `tokens.test.ts`: `5`, `index.test.ts`: `30`, `commands.test.ts`: `20`).
  - `packages/renderer`: `15 passed | 5 skipped` across `2` files (`5` parity tests skipped without `M1_04_PARITY=1`).
  - `apps/web`: `134 passed` across `9` files (`components.test.tsx`: `3`, WASM-backed `canvas.wasm.test.ts`: `7`).
- `cargo test --locked --workspace --offline`: `133 passed, 0 failed` (`lh-adapter`: `18`, `lh-cli`: `32`, `lh-commands`: `24`, `lh-core`: `36`, `lh-gpu`: `1`, `lh-layout`: `6`, `lh-render`: `8`, `lh-text`: `8`).
