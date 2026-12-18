# LayoutHero — Advanced Vector and Editor Precision (M6-10)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-10)
"Path editing, boolean ops if supported, alignment/snapping/precision test suite." Dependencies: M5-05 (done).

## Source of truth
Builds on M1-09 (Vector & shape tools: create vector/shape, edit geometry/fill/stroke; snap and constrain), SCREENS.md view 23 (Vector & shape tools), QUALITY.md (layout geometry, golden fixtures with tolerances). No dedicated V3 screen views for M6-10.

## 1. Path editing (advanced)
- Advanced path editing beyond basic M1-09 geometry: add/delete/move anchor points, adjust Bézier handles, convert point types (corner/smooth), open/close paths.
- Path editing operations are validated commands (M1-03 atomic command API): batch atomicity, undo/redo, conflict, idempotency.
- Invalid path commands rejected with diagnostics (unsupported vector commands, invalid path per SCREENS.md:23 exceptions).

## 2. Boolean operations (if supported)
- Boolean ops considered: union, subtract, intersect, exclude.
- "If supported" — support is declared per host/engine; unsupported ops reported as diagnostics, not silently dropped (M6-07 principle for unsupported conversions).
- Boolean result validated as a command (revision check, apply/reject per M3-05).

## 3. Alignment and snapping
- Alignment: align selected nodes (left/center/right, top/middle/bottom, distribute).
- Snapping: snap to grid, snap to pixels, snap to other nodes/edges; snap toggle on/off.
- Snap constraints preserved through transform (scale, rotate, move).

## 4. Precision test suite
- Layout geometry tests: deterministic recompute, tolerance-based comparison (QUALITY.md:5 golden fixtures with declared tolerances).
- Round-trip precision: geometry round-trip preserves intended shape within tolerance (SCREENS.md:23 acceptance).
- Pixel-snapping precision: snapped coordinates produce integer-aligned output.
- Fuzz tests on geometry edits: random point/handle moves, boolean sequences; inverse restores canonical content (QUALITY.md:4).

## 5. View/task relationship
No dedicated V3 screen views; builds on SCREENS.md view 23 (Vector & shape tools, owned by M1-09). M6-10 is the advanced precision layer on top of M1-09 basic vector tools.

## 6. Dependencies satisfied
- M5-05 (Alpha release checklist): done — clean install, release notes template

## 7. Known limitations
- Advanced vector/precision is a specification artifact; no advanced path editing UI implemented in alpha (pre-alpha per AGENTS.md)
- Boolean ops support declared per engine; not guaranteed
- No claim of Figma-level vector fidelity (PRODUCT.md:22 non-goal — not a Figma clone)

## 8. Signoff
- Path editing specified: yes (section 1)
- Boolean ops (if supported) specified: yes (section 2)
- Alignment/snapping specified: yes (section 3)
- Precision test suite specified: yes (section 4)

Maintainer review required before M6-10 signoff (HANDOFF.md). Link one focused PR with task ID M6-10.

## Next (M6)
- M6-11 AI design intelligence and benchmark (depends M6-03, M6-04 — both done)
- M6-12 Beta/V1 gate (depends M6-05, M6-06, M6-07, M6-09, M6-10, M6-11)
