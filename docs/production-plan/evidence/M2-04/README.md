# M2-04 Evidence — Components, Instances, and Variants

- **Backlog Item:** `M2-04` — Instance propagation, controlled overrides and variants tested (Screens 24 Component instance, 47 Component library, 48 Component variants).
- **Branch:** `t3/component-variants-propagation`

## 1. Component Definitions, Variants, Overrides, & Diagnostics (Rust + TypeScript Parity)

- **Rust (`lh-core`)**
  - [`benchmarks/native/core/src/components.rs`](../../../benchmarks/native/core/src/components.rs): Defines `VariantAxis`, `ComponentVariant`, `ComponentDiagnosticCode` (`missing_source`, `invalid_variant`, `invalid_override`, `duplicate_variant_combination`, `missing_variant_combination`), `ComponentDiagnostic`, `ComponentUsage`, `DocumentDependencyGraph`, `ResolvedInstanceNode`, and `ResolvedInstance`. Implements `validate_component_definition`, `validate_components`, `validate_override_entry`, `validate_variant_selection`, `missing_variant_combinations`, `component_usage`, `document_dependency_graph`, `resolve_instance`, `diagnose_document_components`, `affected_instance_ids`, and `build_detached_subtree`.
  - [`benchmarks/native/core/src/lib.rs`](../../../benchmarks/native/core/src/lib.rs): Extends `Component` (aliased as `ComponentDefinition`) with optional wire-compatible `group`, `variant_axes`, and `variants`, and adds optional `Node.variant` (`#[serde(default, skip_serializing_if = "Option::is_none")]`), integrating `components::validate_components` into canonical v1 validation.
- **TypeScript (`@layouthero/core`)**
  - [`packages/core/src/components.ts`](../../../packages/core/src/components.ts) & [`packages/core/src/index.ts`](../../../packages/core/src/index.ts): 1:1 parity with Rust schema, variant axis/combination validation, whitelist override enforcement, diagnostic generation, dependency graph, and canonical `documentToRustWire` / `rustWireToDocument` serialization.
- **Atomic Undoable Commands (`lh-commands` & `@layouthero/core`)**
  - [`benchmarks/native/commands/src/lib.rs`](../../../benchmarks/native/commands/src/lib.rs) & [`packages/core/src/commands.ts`](../../../packages/core/src/commands.ts): Added `CreateComponent`, `UpdateComponent` (with `ComponentPatch` & `node_patches`), `DeleteComponent`, `CreateInstance`, `SetOverride`, `ResetOverride`, `SetInstanceVariant`, and `DetachInstance`, plus `CommandError` variants (`ComponentNotFound`/`COMPONENT_NOT_FOUND`, `MissingSource`/`MISSING_SOURCE`, `InvalidVariant`/`INVALID_VARIANT`, `InvalidOverride`/`INVALID_OVERRIDE`) and `PreviewDiff` propagation metadata (`affected_instance_ids`, `dependency_counts`).

## 2. Native Adapter & WASM Projection

- [`benchmarks/native/adapter/src/projection.rs`](../../../benchmarks/native/adapter/src/projection.rs):
  - `ProjectionProfile::Shapes` resolves `NodeKind::Instance` nodes by expanding master template subtrees, applying active variant properties, preserving whitelisted local overrides, resolving theme tokens (`Light`/`Dark`), rasterizing shapes/text, and mapping `hit_test(x, y)` back to the canonical instance `Id`.
  - Invalid instances emit explicit adapter diagnostics (`MISSING_SOURCE`, `INVALID_VARIANT`, `INVALID_OVERRIDE`), while `ProjectionProfile::Rectangles` preserves the M1-04 diagnostic contract.
  - Verified in `lh-adapter` (`shape_profile_projects_component_instances_variants_overrides_and_hit_testing`) and `apps/web/src/canvas/canvas.wasm.test.ts` against the compiled `lh_adapter.wasm`.

## 3. Web UI (Screens 24, 47, 48)

- **Screen 47 & 48 ([`ComponentLibrarySection.tsx`](../../../apps/web/src/canvas/ComponentLibrarySection.tsx) inside [`LibraryPanel.tsx`](../../../apps/web/src/canvas/LibraryPanel.tsx)):**
  - Search & group filter across document components, empty-search feedback, real per-component usage counts and token dependencies, one-click instance insertion (`CreateInstance`), master propagation editing with preview diff counts, and Screen 48 variant axis/combination editor with duplicate rejection and missing-combination auto-fill.
- **Screen 24 ([`ComponentInstanceInspector.tsx`](../../../apps/web/src/canvas/ComponentInstanceInspector.tsx) inside [`InspectorPanel.tsx`](../../../apps/web/src/canvas/InspectorPanel.tsx)):**
  - Inspects source component and usage count, surfaces `missing_source`/`invalid_variant`/`invalid_override` alerts, switches variants (`SetInstanceVariant`) while preserving compatible overrides, edits/resets only whitelisted properties (`SetOverride`/`ResetOverride`), and detaches instances (`DetachInstance`) with full undo/redo support.

## 4. Fixtures & Verification Results

- Canonical fixture & propagation diffs: [`component-fixtures.json`](./component-fixtures.json) (validated via `lh-cli --json inspect`) and [`propagation-diffs.json`](./propagation-diffs.json).
- Verification run after final edits (`cargo fmt --all && cargo build --locked --target wasm32-unknown-unknown -p lh-adapter --release --offline && pnpm run typecheck && pnpm test && cargo test --locked --workspace --offline`):
  - `pnpm run typecheck`: passed across `@layouthero/core`, `@layouthero/renderer`, and `web`.
  - `pnpm test`:
    - `packages/core`: `59 passed` across `4` files (`components.test.ts`: `4`, `tokens.test.ts`: `5`, `index.test.ts`: `30`, `commands.test.ts`: `20`).
    - `packages/renderer`: `15 passed | 5 skipped` across `2` files (`5` parity tests skipped without `M1_04_PARITY=1`).
    - `apps/web`: `134 passed` across `9` files (including `components.test.tsx`: `3` and WASM-backed `canvas.wasm.test.ts`: `7`).
  - `cargo test --locked --workspace --offline`: `133 passed, 0 failed` (`lh-adapter`: `18`, `lh-cli`: `32`, `lh-commands`: `24`, `lh-core`: `36`, `lh-gpu`: `1`, `lh-layout`: `6`, `lh-render`: `8`, `lh-text`: `8`).
