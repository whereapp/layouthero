# M8-02 — Tablet precision editing and mobile simple edits

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M8-02)
"Touch/pen gesture and recovery tests; platform-specific limitations." Dependencies: M8-01 (done), M7-02 (done).

## Deliverable
- `docs/production-plan/M8-02-tablet-editing.md` — tablet/mobile editing spec with:
  - Touch/pen gestures: pan, pinch-to-zoom, tap select, long press context menu, stylus anchor point/handle editing; gestures mapped to validated commands (M1-03)
  - Precision editing (tablet): anchor point add/delete/move, Bézier handle, point type convert, path open/close; alignment/snapping; numeric input; keyboard alternative
  - Simple edits (mobile): text, color/fill/stroke, move, resize, undo/redo; unsupported actions hidden or "open on desktop" prompt
  - Recovery tests: two-tab/device conflict via revision-based conflict, save/reopen/export recovery, recovery bundle, invalid batch leaves original unchanged
  - Platform-specific limitations: iOS requires Mac (not built), Android not in scope, touch precision lower than mouse/keyboard, simplified mobile inspector
  - Dependencies satisfied (M8-01, M7-02), known limitations, signoff

## Source of truth
SCREENS.md view 90; builds on M1-08, M1-09, M6-10. No dedicated V3 screen views.

## Validation
- Reviewed against SCREENS.md, M1-08, M1-09, M6-10, PRODUCT.md, QUALITY.md, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M8-02 signoff (HANDOFF.md). Link one focused PR with task ID M8-02.

## Next (M8+)
- M8 complete after M8-02 signoff
- M9-01 Extension SDK and ecosystem (depends M6-12 — done)
