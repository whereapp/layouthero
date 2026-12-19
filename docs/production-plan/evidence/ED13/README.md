# ED13 — Przyciąganie do pikseli (M6-10, P1, Beta)

## Metadata

- Card: `ED13` (`docs/production-plan/v4/ED.md`, M6-10, priority `P1`, stage `Beta`)
- Base SHA: `9bae229` (parent commit `1d986e3`)
- Date: `2026-12-19`
- Reused module: `snapToPixel` from `@layouthero/renderer` (`packages/renderer/src/precision.ts`).

## Scope & Implementation Summary

1. **Project-space edge snapping (`apps/web/src/canvas/snap.ts`)**:
   - Added `pixelSnap?: boolean` to `SnapOptions`.
   - Imported `snapToPixel` from `@layouthero/renderer` and added `snapMoveEdgeToPixel` so moved boxes align their nearest left/right or top/bottom edge to integer document pixels without changing element width/height.
   - Extended `snapMoveRect`, `snapResizeRect`, and `snapPoint` to run pixel edge snapping when `pixelSnap` is `true` and `!disabled` (including when `targets.length === 0`), while preserving fractional coordinates unchanged when disabled/off.

2. **Canvas toggle, shortcut, and live mid-drag toggle (`apps/web/src/canvas/CanvasViewport.tsx`)**:
   - Added `pixelSnapEnabled` state (default `false`) and ref `pixelSnapEnabledRef` plus `Pixel snap: Off` / `Pixel snap: On` toolbar button (`aria-pressed`, `aria-keyshortcuts="p"`) and `P` keyboard shortcut.
   - Extracted `computeGestureSnap` and `refreshActiveGesturePreview` tracking `lastWorld` / `lastShiftKey` / `lastAltKey` on active `move`/`resize` gestures so disabling pixel snap mid-move (`P`, button click, or `Alt`) immediately drops pixel correction to the exact fractional coordinates and commits unrounded values if released while off.
   - Cancelled pending `frameQueue` animation frames on pointer release (`onPointerUp`) so queued move previews cannot linger after commit.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all workspace packages)

pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx src/canvas/canvas.test.tsx
# Test Files  3 passed (3)
# Tests      83 passed (83)  (editing.test.ts 19/19, editing.ui.test.tsx 9/9, canvas.test.tsx 55/55)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Edge alignment across two zoom scales (`Odbiór`) | Move element from `X=10.4` with `pixelSnap` enabled at two scales (`zoom = 0.5` / `1` and `zoom = 2`) | Nearest project-space whole pixel edge (`10` / `15` / `13`) is hit identically across scales | Verified in `editing.test.ts` (`ED13 pixel snapping`) and `editing.ui.test.tsx` (`ED13 pixel snapping UI`) |
| Disable mid-movement + undo (`Próba negatywna`) | Start move at `X=10.4` -> `+5 px` with pixel snap ON (`dragPreview` shows `15`), press `P` mid-move, release, then `Undo` | Live preview immediately drops correction to `15.4`, commits `15.4`, and `Undo` restores exact `10.4` | Verified in `editing.ui.test.tsx` (`ED13 pixel snapping UI`) and `editing.test.ts` |

## Limitations & OPEN Gates

- `Pixel snap` defaults to `Off` so existing fractional-coordinate behavior and `C1-02` magnetic target snapping tests remain unchanged unless activated.
- Video recording of the gesture (`test wideo`) from `Dowód` is not attached in this headless CI workspace; automated unit + React Testing Library pointer-gesture tests cover the full interaction and undo cycle.
