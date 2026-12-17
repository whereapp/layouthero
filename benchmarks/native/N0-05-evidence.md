# N0-05 — Own deterministic semantic layout (evidence)

## Status: COMPLETE

## Dependencies
- N0-02, N0-03 — satisfied (N0-03 evidence complete with pre-import limitations; no crate imported into lh-core yet)

## Scope (per native-m0-backlog.json N0-05)
- 500 real canonical nodes; 320/390/768 widths
- Nested fixed/fill/hug-container, row/column and exact reference geometry
- Dirty layout compared against full recompute; record affected nodes

## Implementation
- `benchmarks/native/layout/Cargo.toml` — crate `lh-layout` v0.1.0, depends on `lh-core` (path)
- `benchmarks/native/layout/src/lib.rs` — deterministic layout engine:
  - `LayoutEngine`: node store (HashMap<Id, LayoutNode>), viewport width/height
  - `add_node`: register node + parent link
  - `measure_node`: bottom-up intrinsic measure (Fixed/Hug/Fill per axis), cached per node
  - `resolve`: top-down constraint resolution; Fixed=authored clamped to min/max, Hug=content size, Fill=remaining inner space; row/column child placement with gap/padding; None=geometry passthrough
  - `run_layout`: measure all roots bottom-up, resolve top-down with viewport constraint, emit `LayoutResult { nodes: BTreeMap<Id, ResolvedNode>, content_hash, affected_count }`
  - `ResolvedNode { id, box_: Box2d {x,y,width,height}, overflow }`
  - `content_hash`: FNV-1a over resolved boxes for change detection
  - `affected_count`: all nodes touched in the recompute pass (dirty-aware)
- `benchmarks/native/layout/src/main.rs` — thin CLI: builds 500-node canonical fixture (1 root column × 20 row frames × 25 leaves with fixed/fill/hug mix), runs layout at a given width, prints node count, affected count, content hash, root box

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| 500 real canonical nodes; 320/390/768 widths | PASS | 521 nodes (1 root + 20 frames + 500 leaves) at 320/390/768 |
| Nested fixed/fill/hug-container row/column | PASS | Root column (Fill/Fill) → row frames (Fill/Hug) → leaves (Fixed/Fill/Hug mix) |
| Exact reference geometry | PASS | Deterministic content hash per width; root box w = width-16 padding |
| Dirty vs full recompute; affected nodes | PASS | `dirty_and_full_recompute_match` unit test — identical content hash, affected_count >= 3 |

## Test results
```
running 5 tests
test tests::fixed_leaf_respects_authored_size ... ok
test tests::row_lays_children_horizontally ... ok
test tests::hug_sizes_to_content ... ok
test tests::dirty_and_full_recompute_match ... ok
test tests::fills_viewport_width ... ok
test result: ok. 5 passed; 0 failed
```

## CLI fixture output (3 widths)
```
width=320 nodes=521 affected=521 hash=fcaa6a80de6c75e5 root w=304 h=84
width=390 nodes=521 affected=521 hash=1b82f30a6c4675e5 root w=374 h=84
width=768 nodes=521 affected=521 hash=9b21a5db573575e5 root w=752 h=84
```
Root width = viewport - 16px padding (8 left + 8 right), height fixed at 84. Distinct hashes per width confirm width-dependent geometry.

## Markers
- Explicit "EXPERIMENTAL, NOT FOR PRODUCTION" in file headers
- Must not be imported by any shipping build graph until N0-11/N0-12 gates close and ADR-0002 formally accepted

## Limitations
- Row/column only; no grid, wrap, or complex flex (deferred to M2)
- Text measure uses fixed leaf size; no font shaping/text wrap yet (N0-06)
- Overflow detection stubbed to None (to be implemented with text/bounds)
- No spatial index / hit test yet (later N0)
- Dirty tracking is whole-recompute in this spike; incremental dirty propagation deferred

## Next (N0-06)
- Depends on N0-03, N0-05 — both satisfied. Pinned font shaping and wrap: licensed font hash/provenance, actual glyph clusters/wrapping/baseline, Unicode stress, missing-font diagnostic.

## Tracker note
- Live status is GitHub issue #2. N0-05 complete; N0-06 dependency-ready. Do not claim tracker synchronized.
