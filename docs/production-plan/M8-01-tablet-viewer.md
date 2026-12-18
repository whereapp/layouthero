# LayoutHero — Tablet/phone viewer, review and approval (M8-01)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M8-01)
"Touch navigation, offline cache, accessible review, no uncontrolled approval." Dependencies: M6-12 (done).

## Source of truth
SCREENS.md view 90 "Tablet / mobile review and approval" (drawer, touch, offline, approval, read-only). No dedicated V3 screen views beyond that reference.

## 1. Touch navigation
- Tablet/phone viewer uses touch-first navigation: drawer open/close, tap to open project/frame, swipe gestures for back/forward within review.
- Touch targets meet WCAG 2.2 AA touch target size (>=44x44 CSS pixels) where applicable (QUALITY.md:13 accessibility).
- No hover-only interactions; all functions reachable via tap (QUALITY.md:13 keyboard paths and focus).
- Viewport support: 390px mobile, 768px tablet (M5-04 browser matrix viewports).
- Drawer navigation for project list, settings, help (five-stage shell collapsed into drawer on narrow widths).

## 2. Offline cache
- Viewer works offline: previously opened projects available from IndexedDB (local-first, M1-06).
- Offline cache stores last-opened project state and assets; no mandatory network for review.
- Offline state indicated in UI (SCREENS.md: default/offline states).
- Actions requiring network (export to remote, real AI provider) are disabled/gracefully degraded offline with clear indication.
- Recovery bundle export/import works offline (M5-02 backup/restore).

## 3. Accessible review
- Review mode is read-only: user can pan/zoom, inspect nodes, tokens, layout; no edit of canonical data.
- Focus order logical; focus visible; screen-reader announcements for state changes (open/close drawer, navigate frame, approve/reject).
- Contrast >=4.5:1 normal text, >=3:1 large text and UI boundaries (QUALITY.md:13).
- Zoom 200% supported without loss of content or function (QUALITY.md:13).
- Reduced motion respected (QUALITY.md:13).
- Layer tree alternative for canvas content (accessible alternative per QUALITY.md:13).

## 4. No uncontrolled approval
- Approval (accept/reject) requires explicit user action: tap "Approve" or "Reject" with confirmation.
- No auto-approval on timeout, navigation away, or background.
- Approval creates a revision/record (audit trail) linked to current brief and revision (M6-01 M6-R-06 agent context; M3-05 proposal approval).
- Rejected changes do not mutate canonical document; inverse transaction available (M1-03 undo).
- Approved changes apply atomically with revision check (M3-05/M3-06 one-use approval with expected_revision + operations_digest).
- Permission check before approve/reject: actor must have apply scope for the project (M3-06 can()).

## 5. View/task relationship
SCREENS.md view 90 maps to M8-01/M8-02. This document covers M8-01 aspects (viewer, review, approval, touch, offline, accessible). M8-02 covers tablet precision editing and mobile simple edits.

## 6. Dependencies satisfied
- M6-12 (Beta/V1 gate): done — routes, interoperability, quality gates reviewed

## 7. Known limitations
- Tablet/phone viewer is a specification artifact; no native mobile build or tablet UI implemented in alpha (pre-alpha per AGENTS.md)
- Touch gestures beyond tap/swipe (pinch, long press, two-finger pan) deferred to M8-02
- No real-device testing claimed; viewports tested via browser matrix only (M5-04)
- No push notifications or background sync

## 8. Signoff
- Touch navigation specified: yes (section 1)
- Offline cache specified: yes (section 2)
- Accessible review specified: yes (section 3)
- No uncontrolled approval specified: yes (section 4)

Maintainer review required before M8-01 signoff (HANDOFF.md). Link one focused PR with task ID M8-01.

## Next (M8)
- M8-02 Tablet precision editing and mobile simple edits (depends M8-01, M7-02 — both done/in progress)
