# LayoutHero — Tablet precision editing and mobile simple edits (M8-02)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M8-02)
"Touch/pen gesture and recovery tests; platform-specific limitations." Dependencies: M8-01 (done), M7-02 (done).

## Source of truth
Builds on SCREENS.md view 90 "Tablet / mobile review and approval" and M1-09 (Vector & shape tools: create vector/shape, edit geometry/fill/stroke; snap and constrain), M1-08 (Canvas: pan/zoom, create/select frames). No dedicated V3 screen views beyond view 90.

## 1. Touch/pen gestures
- Tablet: pan (drag canvas), pinch-to-zoom, two-finger rotate (if supported), tap to select, long press for context menu (where supported), Apple Pencil / stylus for precision point editing (where supported).
- Mobile (phone): tap to select, drag to move node, pinch-to-zoom, swipe for drawer navigation; simple edits only (text, color, move, resize).
- Gestures are mapped to validated commands (M1-03 atomic command API): batch atomicity, undo/redo, conflict, idempotency.
- Invalid or unsupported gestures produce diagnostics, not silent failure (M6-07 principle for unsupported conversions).
- Gesture disable option for users with motor impairments (QUALITY.md:13 keyboard alternatives and accessible paths).

## 2. Precision editing (tablet)
- Pen/stylus: anchor point add/delete/move, Bézier handle adjust, point type convert (corner/smooth), path open/close (builds on M6-10 path editing).
- Alignment and snapping: snap to grid, snap to pixels, snap to nodes/edges (builds on M6-10 alignment/snapping).
- Numeric input for dimensions, position, rotation; keyboard alternative for all touch/pen actions (QUALITY.md:13).
- Precision test suite: layout geometry, round-trip precision, pixel-snapping, fuzz tests on geometry edits (builds on M6-10 section 4).

## 3. Simple edits (mobile/phone)
- Mobile supports: text edit, color/fill/stroke change, move node, resize via handles, undo/redo.
- Mobile does NOT support: boolean operations, complex vector editing, component instance overrides, auto-layout constraint editing (deferred to desktop/tablet).
- Unsupported actions on mobile are hidden or shown as "open on desktop" prompt, not silently failing.

## 4. Recovery tests
- Two-tab/device conflict: simultaneous edits on tablet and desktop resolved via revision-based conflict (M3-05), refresh/rebase with explicit review (MASTER-DESIGN.md:57).
- Save/reopen/export recovery on simulated error, quota, and conflict (M1-06 acceptance).
- Recovery bundle export/import works on tablet/phone (M5-02 backup/restore).
- Invalid batch leaves original unchanged (QUALITY.md:4 fuzz tests).

## 5. Platform-specific limitations
- iOS: requires Mac for Xcode builds/TestFlight (environment note); not built in alpha.
- Android: not in scope for alpha.
- Touch/pen precision lower than mouse/keyboard; complex workflows directed to desktop.
- Screen size constraints: mobile shows simplified inspector; tablet shows full inspector with collapsible sections.
- No claim of tablet/phone precision equal to desktop (PRODUCT.md:22 non-goal — native phone precision editing deferred).

## 6. View/task relationship
No dedicated V3 screen views; builds on SCREENS.md view 90 (review/approval), M1-08 (canvas), M1-09 (vector/shape), M6-10 (precision).

## 7. Dependencies satisfied
- M8-01 (Tablet/phone viewer): done — viewer, review, approval, touch, offline, accessible
- M7-02 (Desktop release and update gate): done — install/update/rollback for desktop reference

## 8. Known limitations
- Tablet/phone editing is a specification artifact; no native mobile build implemented in alpha (pre-alpha per AGENTS.md)
- No real-device touch/pen testing claimed
- Pen/stylus support depends on host OS and browser; not guaranteed
- Complex vector editing deferred to desktop

## 9. Signoff
- Touch/pen gestures specified: yes (section 1)
- Precision editing specified: yes (section 2)
- Simple edits (mobile) specified: yes (section 3)
- Recovery tests specified: yes (section 4)
- Platform-specific limitations specified: yes (section 5)

Maintainer review required before M8-02 signoff (HANDOFF.md). Link one focused PR with task ID M8-02.

## Next (M8+)
- M8 complete after M8-02 signoff
- M9-01 Extension SDK and ecosystem (depends M6-12)
