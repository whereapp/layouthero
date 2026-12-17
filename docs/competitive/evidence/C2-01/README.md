# C2-01 Evidence — Responsive Semantic Layout Oracle

- **Backlog Item:** `C2-01` (`M2-01`) — Owned fixed/fill/hug, nested min/max/gap, alignment (`start`/`center`/`end`/`justify`); 4 sizes (`320`, `390`, `768`, `1440`), differential full/incremental, overflow diagnostics.
- **Note on wrap/grid:** Current v1 `Layout` schema in `lh-core` and `@layouthero/core` supports `none`, `row`, and `column`; wrap/grid remain out of v1 schema scope and are rejected cleanly by schema validation (`validateLayoutInput`).
- **Deliverables:**
  - Fixture: [`layout-oracle-fixture.json`](./layout-oracle-fixture.json)
  - Multi-width oracle output (`320`, `390`, `768`, `1440`): [`layout-oracle.json`](./layout-oracle.json)
  - Differential full vs incremental dirty counts & overflow report: [`dirty-counts.json`](./dirty-counts.json)
- **Measures:** `K01`, `K07`

## 1. Reproducible Oracle Verification

Generated directly via `cargo run --locked --offline -p lh-adapter --example c2_01_oracle` and verified with `lh-cli --json inspect docs/competitive/evidence/C2-01/layout-oracle-fixture.json` (`"ok": true`):

| Width | Total Nodes | Full Affected | Clean Inc Affected | Single-Leaf Inc Affected | Differential Hash Match | Overflow Detected |
|---:|---:|---:|---:|---:|:---:|---|
| `320` | `12` | `12` | `0` | `4` | `true` | `horizontal: ["content-col"]` |
| `390` | `12` | `12` | `0` | `4` | `true` | `horizontal: ["content-col"]` |
| `768` | `12` | `12` | `0` | `4` | `true` | none (`0`) |
| `1440` | `12` | `12` | `0` | `4` | `true` | none (`0`) |

## 2. Implementation & UI Coverage

- **Rust (`lh-layout`, `lh-adapter`):** nested `row`/`column`, `padding`/`gap`, `start`/`center`/`end`/`justify`, `fixed`/`fill`/`hug` with water-filling `[min, max]` clamping, relative `Layout::None` overflow detection, true subtree-skipping dirty recompute, and `run_responsive_oracle`.
- **TypeScript & Web UI (`@layouthero/core`, `apps/web`):** `validateLayoutInput`, `validateSizingInput`, `analyzeNodeLayoutDiagnostics`, `setLayoutBatch`, `updateNodeSizingBatch`, Screen 20 Auto Layout & Sizing Inspector controls with live WASM `projectedNodes` overflow diagnostics and undo/redo.
