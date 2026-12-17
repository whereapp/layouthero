# C2-02 Evidence — Portable Design Tokens and Themes

- **Backlog Item:** `C2-02` — Typed color/type/spacing/radius/aliases, light/dark; token cycles rejected, export compatible subset with unsupported warnings.
- **Deliverables:** Token fixtures ([`token-fixtures.json`](./token-fixtures.json)), Theme & DTCG export/import report ([`theme-dtcg-report.json`](./theme-dtcg-report.json)), Rust + TypeScript unit/integration tests.
- **Measures:** `K01`, `K09`

## 1. Fixture & Resolution Coverage ([`token-fixtures.json`](./token-fixtures.json))

- Validated with `lh-cli --json inspect docs/competitive/evidence/C2-02/token-fixtures.json` (`{"ok":true,...}`).
- Contains 9 typed tokens across all 4 required kinds (`color`, `typography`, `spacing`, `radius`), including:
  - Multi-hop alias chain (`tok-semantic-accent` -> `tok-palette-indigo`).
  - Per-mode light/dark aliases (`tok-surface-card` resolving to different surface tokens under `light` vs `dark` artwork themes).
  - Node bindings (`card-root`, `heading-text`, `override-chip`) exercising light/dark switch responsiveness alongside local `overrides.paint` preservation.

## 2. Theme Switching, Cycle Rejection, & DTCG Subset Diagnostics ([`theme-dtcg-report.json`](./theme-dtcg-report.json))

Generated directly via `@layouthero/core` against [`token-fixtures.json`](./token-fixtures.json):

- **Light vs Dark Artwork Theme & Override Precedence:**
  - `cardResolvedPaint` updates from `{r:255, g:255, b:255, a:255}` in `light` mode to `{r:32, g:36, b:49, a:255}` in `dark` mode.
  - `overrideBadgeResolvedPaint` retains `{r:179, g:62, b:71, a:255}` in both `light` and `dark` modes due to local `overrides.paint`.
- **Cycle Rejection:**
  - Importing cyclic DTCG tokens (`{a}` <-> `{b}`) is rejected cleanly with `ALIAS_CYCLE`.
  - Direct, transitive (`A -> B -> C -> A`), and per-mode alias cycles are rejected in both Rust (`lh-core`) and TypeScript (`@layouthero/core`), as well as pre-filtered in the UI alias picker.
- **DTCG Compatible Subset Export & Import Diagnostics:**
  - Roundtrip export/import of the fixture imports all `9` tokens with `0` errors and explicit compatibility warnings: `THEME_MODES_SUBSET`, `PER_MODE_ALIAS_FLATTENED`, `NODE_BINDINGS_OMITTED`.
  - Probing unsupported DTCG constructs (e.g., `shadow` tokens) emits `UNSUPPORTED_DTCG_TYPE` warnings without crashing import/export.

## 3. Verification Summary

Verified after final edits via `cargo fmt --all && cargo build --target wasm32-unknown-unknown -p lh-adapter --release --locked --offline && pnpm run typecheck && pnpm test && cargo test --locked --workspace --offline`:

- `pnpm run typecheck`: passed (`@layouthero/core`, `@layouthero/renderer`, `web`).
- `pnpm test`:
  - `packages/core`: `55 passed` across `3` files (`tokens.test.ts`: `5`, `index.test.ts`: `30`, `commands.test.ts`: `20`).
  - `packages/renderer`: `15 passed | 5 skipped` across `2` files (`5` parity tests skipped without `M1_04_PARITY=1` / native parity binary).
  - `apps/web`: `130 passed` across `8` files (including `tokens.test.tsx` and `canvas.wasm.test.ts`).
- `cargo test --locked --workspace --offline`: `128 passed, 0 failed` (`lh-adapter`: `17`, `lh-cli`: `32`, `lh-commands`: `23`, `lh-core`: `33`, `lh-gpu`: `1`, `lh-layout`: `6`, `lh-render`: `8`, `lh-text`: `8`).
