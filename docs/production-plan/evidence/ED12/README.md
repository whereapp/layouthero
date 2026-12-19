# ED12 — Zaznaczanie kierunkowe

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/selection.ts`
  - `MarqueeMode = "intersect" | "contain"`.
  - `marqueeSelectable(page, sceneNodes, marquee, mode)` distinguishes full containment (`contain`) from any crossing (`intersect`, default for backward compatibility).
  - Rotated layers use oriented corners (SAT-like axis projection for intersection; all four corners inside for containment), not the unrotated bounding box.
  - Existing hidden/locked filtering and frame clipping remain in place.
- UI: `CanvasViewport.tsx`
  - Toolbar toggle `Marquee: Intersect` / `Marquee: Contain` with `aria-pressed` and status report.
  - Marquee overlay has `data-marquee-mode` and visible mode label (`Intersect` / `Contain`); solid vs dashed border CSS per mode.
  - Escape during a marquee gesture restores the previous selection ID set and reports `Selection restored.`

## Acceptance (Odbiór)

- Input: rect `half` at `(0,0,100,50)`; marquee `{x:50,y:0,width:100,height:60}` crosses half of it; enclosing marquee `{x:-10,y:-10,width:140,height:80}` contains it.
- Expected: only intersect mode adds a half-crossed element; both modes add a fully enclosed element.
- Actual:
  - Half-crossed: `intersect -> ["half"]`, `contain -> []`.
  - Fully enclosed: both modes -> `["half"]`.
- Rotated layer test: box `(0,50,100,20)` rotated `45°` around centre `(50,60)`:
  - Marquee at unrotated bbox corner `(88,51,10,8)`: `intersect -> []` (oriented corners exclude it).
  - Marquee over rotated strip `(35,40,15,15)`: `intersect -> ["half"]`.
  - Marquee containing unrotated box `(0,50,100,21)` but not rotated corners: `contain -> []`, `intersect -> ["half"]`.
  - Big marquee `(-10,0,140,130)`: `contain -> ["half"]`.
- UI test: toggle button switches `Marquee: Intersect` ↔ `Marquee: Contain`; in contain mode half-cross drag yields no selection; in intersect mode same drag selects only `box` (1 selected, data-selection-id="box"); overlay data attribute and text show active mode.

## Negative test (Próba negatywna)

- Esc restores previous ID set: start with selection `["other"]`; pointer down on empty space starts a marquee and clears selection; pointer move shows marquee; Escape restores `data-selection-id="other"`, removes marquee overlay, reports `Selection restored.`; pointer up afterwards does not clear or replace the selection.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED12 cases: 2 pure tests + 1 UI test = 3 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- UI tested in jsdom only; no browser visual check of border style/mode label. OPEN: human visual review.
- Rotated layer clipping inside a frame uses the clipped axis-aligned rect before rotation; standalone rotated layers are covered by tests.
- Marquee starts only without Shift (unchanged existing behavior); additive selection with Shift is not offered.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
