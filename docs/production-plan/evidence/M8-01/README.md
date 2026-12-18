# M8-01 — Tablet/phone viewer, review and approval

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M8-01)
"Touch navigation, offline cache, accessible review, no uncontrolled approval." Dependencies: M6-12 (done).

## Deliverable
- `docs/production-plan/M8-01-tablet-viewer.md` — tablet/phone viewer spec with:
  - Touch navigation: drawer, tap to open, swipe back/forward, touch targets >=44x44, no hover-only, viewport 390/768
  - Offline cache: IndexedDB last-opened state, assets, offline UI state, network-dependent actions degraded gracefully
  - Accessible review: read-only mode, pan/zoom, inspect nodes/tokens/layout, focus order, screen-reader announcements, contrast, zoom 200%, reduced motion, layer tree alternative
  - No uncontrolled approval: explicit Approve/Reject with confirmation, no auto-approval, audit trail, rejected changes don't mutate canonical data, atomic apply with revision check, permission check before approve/reject
  - View/task relationship (SCREENS.md view 90), dependencies satisfied (M6-12), known limitations, signoff

## Source of truth
SCREENS.md view 90 "Tablet / mobile review and approval". Referenced, not duplicated.

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, QUALITY.md, M6-12, BACKLOG.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M8-01 signoff (HANDOFF.md). Link one focused PR with task ID M8-01.

## Next (M8)
- M8-02 Tablet precision editing and mobile simple edits (depends M8-01, M7-02 — M7-02 done)
