# M8-02 — Tablet precision editing and mobile simple edits

## Status
**Automated model tests passed; no native touch/pen device run.** Hardware and manual gates pending; no release implied.

## Acceptance (BACKLOG.md: M8-02)
"Touch/pen gesture and recovery tests; platform-specific limitations." Dependencies: M8-01, M7-02.

## Implementation
- `packages/platform/src/tablet.ts` — `detectGesture` (tap, long-press, swipe, pen-tap, pen-drag, pinch, two-finger pan, disable option), `applyCanvasGesture` (V4 M8-02.01: pinch/two-finger pan change camera viewport only and never touch node geometry, unrecognised gestures return diagnostics), `applyPenAction` / `applyNumericPenInput` (path anchors/handles/snap, numeric parity), mobile simple-edit allow-list with `OPEN_ON_DESKTOP` for unsupported actions, IME commit/cancel session, `createSuspendableEditSession` / `resumeSuspendableEditSession` (V4 M8-02.01: checkpoint with document + undo/redo cursor, resume, undo, redo, rejected invalid checkpoint).
- Spec: `docs/production-plan/M8-02-tablet-editing.md`.
- Tests: `packages/platform/src/c7-02.test.ts` (7 tests), `packages/platform/src/m8.test.ts` (M8-02.01). Evidence: `v4-evidence.json` and `docs/competitive/evidence/C7-02/device-test-report.json`.

## Automated results (Linux x64, node v22.23.5)
- Pinch (two touch pointers, distance 100 → 150) was recognised with scale `1.5`; viewport zoom changed `1 → 1.5` with `documentTouched: false` and node geometry unchanged. Two-finger pan `dx: 20, dy: 0` moved only the camera and left node geometry unchanged. Empty input produced `GESTURE_NOT_RECOGNISED`.
- Pen drag was distinguished from touch swipe (`pen-drag` vs `swipe`).
- Touch/pen drag moved the layer by `(24, 8)` through a validated `UpdateNode` command (20,24 → 44,32, width 120); after suspend the checkpoint (revision 2) was resumed with geometry restored, undo restored (20,24), redo restored (44,32), and numeric input `(44, 32)` on a fresh session produced the same canonical geometry/nodes without manifest-cursor fields.
- Invalid checkpoint JSON was rejected with `INVALID_CHECKPOINT`.
- Earlier C7-02 cases still cover pen pixel/node snap, numeric parity, mobile simple edits with undo/redo, IME commit/cancel and offline conflict recovery.

## Pending / not claimed
- No real iPad/iPhone touch or Apple Pencil hardware run, no OS sleep/process-kill recovery test, no real-device IME or manual keyboard-alternative audit.
- Platform limitations: iOS requires macOS/Xcode (not available here); Android is out of alpha scope.
- Maintainer C6-08/C7 gates and release approval remain open.

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
