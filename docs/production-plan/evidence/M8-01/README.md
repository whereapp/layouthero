# M8-01 — Tablet/phone viewer, review and approval

## Status
**Automated model tests passed; no native iPad/iPhone/Android build or physical-device run.** Human/hardware gates pending; no release implied.

## Acceptance (BACKLOG.md: M8-01)
"Touch navigation, offline cache, accessible review, no uncontrolled approval." Dependencies: M6-12.

## Implementation
- `packages/platform/src/tablet.ts` — `createReviewSession` (explicit confirm + write permission required, timeout never auto-approves, single decision), `createOfflineReviewWorkspace` (V4 M8-01.01: cached offline copy, local comment drafts, reconnect check that blocks stale revision with `STALE_REVISION` and lost write role with `FORBIDDEN`), gesture recognition (`detectGesture`), accessible review model (`buildViewerAccessibilityModel`: keyboard-reachable controls, focus order, announcements, contrast/zoom/reduced-motion requirements), offline edit queue with explicit conflict resolution.
- Spec: `docs/production-plan/M8-01-tablet-viewer.md`.
- Tests: `packages/platform/src/c7-02.test.ts` (7 tests), `packages/platform/src/m8.test.ts` (M8-01.01). Evidence: `v4-evidence.json` and `docs/competitive/evidence/C7-02/device-test-report.json`.

## Automated results (Linux x64, node v22.23.5)
- Offline review workspace opened a cached copy identical to the source document, reported `{offline: true, cachedProject: true, cachedRevision: 3, networkRequired: false}`, and stored the local comment draft `"Sprawdź odstęp w stopce"` at revision 3.
- After reconnect at revision 3 the owner approved with explicit confirmation; the canonical document was not mutated by the review decision.
- Reconnect with a newer revision (`currentRevision: 4` against reviewed revision 3) returned `STALE_REVISION`, `canApprove: false`, approval blocked and no decision created.
- Reconnect with lost write role (viewer actor) returned `FORBIDDEN`, `canApprove: false`, approval blocked and no decision created.
- Earlier C7-02 cases still cover viewer rejection, confirmation requirement, idle-timeout non-approval, accessibility model (10 controls, valid focus order, keyboard reachability) and offline conflict/rebase/snapshot restore.

## Pending / not claimed
- No native iPad/iPhone viewer, app binary or real-device review; device tests remain `PENDING HARDWARE` (`iPad (iPadOS)`, `iPhone (iOS)` `NOT RUN`; Android tablet out of alpha scope).
- No manual accessibility or keyboard/AT audit on real AT; no human approval.
- Maintainer C6-08/C7 gates and release approval remain open.

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
