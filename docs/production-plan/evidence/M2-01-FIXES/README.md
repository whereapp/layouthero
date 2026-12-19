# Layout Engine Bug Fixes — M2-01/C2-01

**Backlog Items:** `M2-01` (Auto Layout and Sizing), `C2-01` (Wrap/Grid oracle)
**Stage:** M2.
**Depends:** `M1-12` (Core workflow gate — complete).
**Status:** Fixed and verified.

## Bugs Fixed

### 1. Transitive Fill-in-Hug Parent Diagnostic (TS Core)

**File:** `packages/core/src/layout.ts`

**Problem:** `analyzeNodeLayoutDiagnostics` only detected `FILL_IN_HUG_PARENT` for direct parent-child pairs. A chain like `Hug(parent) → Fill(child) → Fill(grandchild)` was not flagged for the grandchild, even though the grandchild's Fill mode would collapse to 0 at the Hug boundary.

**Fix:** Added `hasHugAncestorWithFillChain(byId, startParentId, axis)` — walks up the ancestor chain and returns `true` if any ancestor is `hug`-sized on the given axis and all intermediate nodes are `fill`-sized on that axis. Applied per-axis (width=0, height=1).

**Before:**
```typescript
if (node.size_mode[0] === "fill" && parent.size_mode[0] === "hug" && node.min[0] === 0) { ... }
```

**After:** Immediate check retained, plus transitive chain check via `hasHugAncestorWithFillChain`.

### 2. Double Padding Subtraction — Superseded by M2-01 PF01

**Investigation:** Reviewed both TS (`packages/core/src/layout.ts`) and Rust (`benchmarks/native/layout/src/lib.rs`) overflow computations. Padding is subtracted exactly once from container dimensions (`nodeBox.width - padH`, `inner_w = box_.width - pl - pr`). No double subtraction found in either implementation.

**Correction (M2-01 PF01):** That review covered overflow computations only, not `LayoutEngine::resolve()` sizing. PF01 reproduced double own-padding subtraction there: `fill_w`/`fill_h` subtracted own padding from `Exact`/`Stretch` constraints and `inner_w`/`inner_h` subtracted it again. Fixed in `benchmarks/native/layout/src/lib.rs` and documented with exact fixture/parity evidence in [`M2-01-PF01/README.md`](../M2-01-PF01/README.md).

### 3. Fill/Hug/Fixed Sizing Modes — Verified Correct

**TS Core:** `geometryToCss` in export package and `validateSizingInput` in core correctly handle `fixed`/`fill`/`hug` with min/max clamping.

**Rust Native:** `measure_node` and `resolve` in `benchmarks/native/layout/src/lib.rs` correctly handle `SizeMode::Fixed`/`SizeMode::Hug`/`SizeMode::Fill` with min/max clamping and water-filling distribution.

## Verification

### New Tests (`packages/core/src/layout.test.ts`)

| Test | Scenario | Result |
|------|----------|--------|
| Nested Fill chain of 3 | Fill → Fill → Hug, flags FILL_IN_HUG_PARENT | PASS |
| Direct Fill inside Hug | Fill → Hug, flags FILL_IN_HUG_PARENT | PASS |
| Fill inside Fixed (not Hug) | Fill → Fixed, no false positive | PASS |
| Padding exceeds container | Padding > box size, flags PADDING_EXCEEDS_SIZE | PASS |
| Padding within container | Padding ≤ box size, no false positive | PASS |
| Child min exceeds container max | Row: child min > parent max, flags CHILD_MIN_EXCEEDS_CONTAINER | PASS |
| Horizontal overflow in row | Content width > inner width, flags OVERFLOW_HORIZONTAL | PASS |
| Invalid constraints | min > max, flags INVALID_CONSTRAINT | PASS |

### Full Workspace Validation

```
pnpm run typecheck  — 0 errors (14 workspaces)
pnpm test           — all pass (core 112, export 8, quality 18, provider 85, task-composer 34, permissions 12, proposal 14, mcp 8, secrets 23, web 163, renderer 21, mcp-client 6, mcp-slice 3)
pnpm run build      — OK (chunk-size warning only)
cargo test          — all Rust tests pass
```

## Files Changed

- `packages/core/src/layout.ts` — Added transitive fill-in-hug detection (`hasHugAncestorWithFillChain`)
- `packages/core/src/layout.test.ts` — New test file (8 tests)

## Next

M4-02 (HTML/CSS and React exporters) — complete, see separate evidence.
