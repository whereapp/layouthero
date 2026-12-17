# M2-01 Evidence — Auto Layout and Sizing (Screen 20)

- **Work Package:** `M2-01` — Nested rows/columns, padding/gap, fixed/fill/hug; deterministic at widths and undo.
- **Linked Competitive Evidence:** [C2-01](../../../competitive/evidence/C2-01/README.md) (`layout-oracle.json`, `dirty-counts.json`, `layout-oracle-fixture.json`).
- **Verification:**
  - `lh-layout` unit tests (`11/11`) covering row/column nesting, padding/gap, `start`/`center`/`end`/`justify`, `fixed`/`fill`/`hug`, min/max clamping + water-filling, `Overflow::{None,Horizontal,Vertical,Both}`, `320/390/768/1440` determinism, and differential dirty subtree skipping.
  - `lh-adapter` unit tests (`21/21`) covering `OverflowSummary` and `run_responsive_oracle` differential parity.
  - `@layouthero/core` (`packages/core/src/commands.test.ts`) & `apps/web` (`apps/web/src/canvas/canvas.test.tsx`) verifying `SetLayout`, sizing `UpdateNode` min/max validation, undo/redo restoration, and Screen 20 Inspector diagnostics.
