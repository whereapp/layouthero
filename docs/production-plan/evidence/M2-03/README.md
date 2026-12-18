# M2-03 Evidence — Token Schema, Aliases, and Artwork Themes

- **Backlog Item:** `M2-03` — Typed token aliases and cycle rejection, light/dark artwork themes separate from chrome (Screens 43 Library overview, 44 Color tokens, 45 Typography tokens, 46 Spacing & radius).
- **Branch:** `t3/typed-design-tokens-themes`

## 1. Typed Token Schema, Resolution, & Commands (Rust + TypeScript Parity)

- **Rust (`lh-core`)**
  - [`benchmarks/native/core/src/tokens.rs`](../../../benchmarks/native/core/src/tokens.rs): Defines `ArtworkTheme` (`Light` / `Dark`), `TokenModes`, `TokenBindings`, `TokenBindingProperty`, `ColorValue`, `TypographyValue`, `TypedTokenValue`, `ResolvedToken`, and `TokenUsage`. Implements `validate_tokens` (type validation, non-negative `spacing`/`radius`, direct/transitive/per-mode alias cycle rejection, node `token_bindings` validation), `resolve_token`, `would_create_alias_cycle`, `contrast_ratio`, `token_usage`, `resolve_node_paint`, `resolve_node_typography`, `resolve_node_layout`, and `resolve_node_radius`.
  - [`benchmarks/native/core/src/dtcg.rs`](../../../benchmarks/native/core/src/dtcg.rs): Implements DTCG subset export/import (`export_tokens_to_dtcg`, `import_tokens_from_dtcg`, `DtcgDiagnostic`, `DtcgExportOptions`, `DtcgExportResult`, `DtcgImportResult`) with explicit diagnostics (`THEME_MODES_SUBSET`, `PER_MODE_ALIAS_FLATTENED`, `MISSING_THEME_VALUE`, `NODE_BINDINGS_OMITTED`, `DIMENSION_KIND_LOSS`, `NAME_COLLISION`, `UNSUPPORTED_DTCG_TYPE`, `UNSUPPORTED_DTCG_VALUE`).
  - [`benchmarks/native/core/src/lib.rs`](../../../benchmarks/native/core/src/lib.rs): Adds optional `Node.token_bindings`, `Token.modes`, and `Manifest.artwork_theme` (wire-compatible via `skip_serializing_if = "Option::is_none"`), integrates `tokens::validate_tokens`, and adds `typed_tokens_themes_transitive_cycles_and_dtcg_roundtrip`.
- **TypeScript (`@layouthero/core`)**
  - [`packages/core/src/tokens.ts`](../../../packages/core/src/tokens.ts) & [`packages/core/src/dtcg.ts`](../../../packages/core/src/dtcg.ts): 1:1 parity with Rust schema, cycle detection, light/dark resolution, override-preserving `resolveNodePaint`, contrast check, usage counts, and DTCG export/import diagnostics.
  - [`packages/core/src/index.ts`](../../../packages/core/src/index.ts): Wires `token_bindings`, `modes`, `artwork_theme` through canonical JSON v1 validation and `documentToRustWire` / `rustWireToDocument`.
- **Atomic Undoable Commands (`lh-commands` & `@layouthero/core`)**
  - [`benchmarks/native/commands/src/lib.rs`](../../../benchmarks/native/commands/src/lib.rs) & [`packages/core/src/commands.ts`](../../../packages/core/src/commands.ts): Added `CreateToken`, `UpdateToken` (`TokenPatch`), `DeleteToken`, `SetArtworkTheme`, and `BindToken` (`node_id`, `property`, `token_id`, optional `override_key`), `NodePatch` support for `overrides` / `token_bindings`, `TokenNotFound` (`TOKEN_NOT_FOUND`), and preview diff entries for tokens and artwork theme changes.

## 2. Adapter / Renderer Behavior & Diagnostics

- [`benchmarks/native/adapter/src/projection.rs`](../../../benchmarks/native/adapter/src/projection.rs):
  - `ProjectionProfile::Shapes` resolves node `token_bindings` (`fill`, `typography`, `gap`, `padding`, `radius`) against `effective_artwork_theme(&document)` without dropping `text.characters` or local `overrides`, and emits `UNSUPPORTED_CORNER_RADIUS` when a resolved radius token has a non-zero corner radius.
  - `ProjectionProfile::Rectangles` preserves the M1-04 `UNSUPPORTED_TOKENS` diagnostic contract.
  - Verified by `shape_profile_resolves_bound_tokens_for_active_artwork_theme` in `lh-adapter` and `canvas.wasm.test.ts` in `apps/web` against the compiled `lh_adapter.wasm`.

## 3. Web UI (Screens 43–46, Separate Artwork Theme Switcher)

- [`apps/web/src/canvas/LibraryPanel.tsx`](../../../apps/web/src/canvas/LibraryPanel.tsx) & [`apps/web/src/canvas/tokenCommand.ts`](../../../apps/web/src/canvas/tokenCommand.ts):
  - **Screen 43 (Library Overview):** Real token category counts, active node-binding counts, starter token seeding, and DTCG JSON export/import with diagnostics surface.
  - **Screen 44 (Color Tokens):** Light/Dark mode color editors, cycle-safe alias picker, and WCAG contrast ratio preview.
  - **Screen 45 (Typography Tokens):** Family, size, line height, weight, letter spacing, pinned-font warning indicator, and live typography sample preview.
  - **Screen 46 (Spacing & Radius Tokens):** Non-negative spacing/radius validation and usage-aware detach/delete flow.
  - **Artwork Theme Switcher:** Dedicated Light/Dark artwork theme switch updating `Manifest.artwork_theme` (`data-artwork-theme` on `.lh-canvas-view` in [`CanvasViewport.tsx`](../../../apps/web/src/canvas/CanvasViewport.tsx)) independently from app chrome theme.
- [`apps/web/src/canvas/InspectorPanel.tsx`](../../../apps/web/src/canvas/InspectorPanel.tsx) & [`apps/web/src/routes/Design.tsx`](../../../apps/web/src/routes/Design.tsx): Bind/detach tokens for fill, typography, gap, padding, radius, and instance overrides (with resolved color & alias trail), plus `Layers` / `Library` tabs and toolbar `Toggle artwork theme`.

## 4. Fixtures & Verification Results

- Token fixture: [`token-fixtures.json`](./token-fixtures.json) (validated via `lh-cli --json inspect docs/production-plan/evidence/M2-03/token-fixtures.json` -> `{"ok":true,...}`).
- Verification run after final edits (`cargo fmt --all && cargo build --target wasm32-unknown-unknown -p lh-adapter --release --locked --offline && pnpm run typecheck && pnpm test && cargo test --locked --workspace --offline`):
  - `pnpm run typecheck`: passed across `@layouthero/core`, `@layouthero/renderer`, and `web`.
  - `pnpm test`:
    - `packages/core`: `55 passed` across `3` test files (`tokens.test.ts`: `5`, `index.test.ts`: `30`, `commands.test.ts`: `20`).
    - `packages/renderer`: `15 passed | 5 skipped` across `2` test files (`5` Playwright/native parity tests skipped without `M1_04_PARITY=1` / native parity binary).
    - `apps/web`: `130 passed` across `8` test files (including `tokens.test.tsx` and WASM-backed `canvas.wasm.test.ts`).
  - `cargo test --locked --workspace --offline`: `128 passed, 0 failed` (`lh-adapter`: `17`, `lh-cli` unit + 5 integration suites: `32`, `lh-commands`: `23`, `lh-core`: `33`, `lh-gpu`: `1`, `lh-layout`: `6`, `lh-render`: `8`, `lh-text`: `8`).
