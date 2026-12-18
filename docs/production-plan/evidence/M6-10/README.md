# M6-10 — Advanced vector and editor precision

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M6-10)
"Path editing, boolean ops if supported, alignment/snapping/precision test suite." Dependencies: M5-05 (done).

## Deliverable
- `docs/production-plan/M6-10-vector-precision.md` — vector/precision spec with:
  - Path editing: advanced anchor point/handle/path-type editing as validated commands (M1-03)
  - Boolean ops if supported: union/subtract/intersect/exclude; unsupported reported as diagnostics
  - Alignment/snapping: align nodes, snap to grid/pixels/nodes; snap toggle
  - Precision test suite: layout geometry tests, round-trip precision, pixel-snapping, fuzz tests
  - Dependencies satisfied (M5-05), known limitations, signoff

## Source of truth
M1-09, SCREENS.md view 23, QUALITY.md. No dedicated V3 screen views.

## Validation
- Reviewed against M1-09, SCREENS.md, QUALITY.md, PRODUCT.md, BACKLOG.md, MASTER-DESIGN.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M6-10 signoff (HANDOFF.md). Link one focused PR with task ID M6-10.

## Next (M6)
- M6-11 AI design intelligence and benchmark (depends M6-03, M6-04 — both done)
- M6-12 Beta/V1 gate (depends M6-05, M6-06, M6-07, M6-09, M6-10, M6-11)
