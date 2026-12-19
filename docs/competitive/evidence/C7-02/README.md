# C7-02 — Tablet review and native touch editing

Status: **automated model evidence complete; native iPad/iPhone build and physical-device tests PENDING.** No tablet/phone app, TestFlight build or device test claim is made. C7-01 native builds and C6-08 maintainer decision remain open.

## Scope

Parent tasks: M8-01, M8-02. Acceptance: native iPad review approval plus precise touch/edit subset, phone simple edit as original scope; pen/IME/AT tests and offline recovery.

## Code

- `packages/platform/src/tablet.ts` — `createReviewSession` (explicit confirmation, write permission through `@layouthero/permissions`, no approval on idle timeout, approved/rejected record linked to revision and brief revision); `detectGesture` (tap, long-press, swipe, pen-tap, pen-drag, pinch, two-finger pan, gesture-disable option); `applyPenAction` / `applyNumericPenInput` reusing `@layouthero/renderer` precision path model with pixel/grid/node snapping; phone allow/deny list (`OPEN_ON_DESKTOP` for unsupported actions); `createImeSession`; viewer accessibility model; offline edit queue with explicit conflict resolution and snapshot/history restore.
- Tests: `packages/platform/src/c7-02.test.ts` (7 tests). Evidence generated: `docs/competitive/evidence/C7-02/device-test-report.json`.

## Real automated results (Linux x64, simulated host logic)

- Review: viewer approval rejected (`FORBIDDEN`); missing confirmation rejected (`CONFIRMATION_REQUIRED`); idle timeout left review pending (`autoApproved: false`); owner approval recorded revision 3 and brief revision `brief-r2`; second decision blocked (`ALREADY_DECIDED`); editor rejection recorded.
- Gestures (9 cases): tap, long-press, swipe left/down, pen-tap, pen-drag, pinch, two-finger pan recognised; with `gesturesEnabled: false` swipe returned `none` / `gestures-disabled`.
- Pen: pixel snap on add-anchor (50.4, 8.6 → 50, 9); node snap (3.2, 2.1 → target 5, 4); numeric input produced the same canonical path as drag; handle adjusted; point converted to smooth; open/close path worked; deleting the last anchor rejected with diagnostic.
- Phone actions: all 7 simple actions supported; all 4 desktop-only actions returned `OPEN_ON_DESKTOP`; edit-text, change-fill, move and resize applied to `DocumentStore`; unsupported action left revision and document unchanged; 4 undo + 4 redo restored expected geometry.
- IME: partial composition "にほ" was not committed ("Hello" remained); composition end committed "日本" once; cancelled composition left committed text unchanged.
- Accessibility model: 10 controls with unique increasing focus order, keyboard instructions for each; announcements for open/close drawer, navigate frame, approve, reject; declared minimum contrast 4.5 normal text, zoom 200%, no hover-only interaction, layer tree alternative. This is a model declaration, not a manual accessibility audit.
- Offline recovery: stale tablet edit conflict detected and did not overwrite desktop edit; `accept_remote` and `rebase` resolutions explicit; snapshot + history restored undo; invalid batch left document unchanged.

## Pending / not claimed

- `nativeDeviceBuild`: `built: false`, `ipadAppBuilt: false`, `iphoneAppBuilt: false`, `androidBuilt: false` — no native mobile build exists.
- `deviceTests`: `PENDING HARDWARE`; iPad/iPhone/Android device tests and human approval not run. Real touch, pen, IME, screen-reader/AT and offline recovery on devices remain open.
- No real-device performance/precision comparison is claimed; all results are model-level on Linux.
- Maintainer gates C6-08, C7-01 and manual accessibility remain unsigned.

## Reproduce

```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
