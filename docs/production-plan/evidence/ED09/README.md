# ED09 — Nieskończone płótno

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- `apps/web/src/canvas/camera.ts` keeps camera translation/zoom separate from document geometry and adds:
  - `MAX_CAMERA_COORDINATE = 1_000_000_000` and `clampCamera` / `isCameraClamped`.
  - `panBy`, `zoomAtPoint`, `fitBounds` clamp through `clampCamera`; non-finite pan input is ignored.
  - `panCameraByWorld` and `centerCameraOn` for world-space navigation (used by minimap).
- Existing document model allows negative geometry (`MAX_COORDINATE` bound, no non-negative check on x/y); camera reads/writes never mutate the document.
- `CanvasViewport.tsx` already applies camera only as a CSS transform; no document mutation from pan/zoom.

## Acceptance (Odbiór)

- Input: two root frames: `near` at `(-500,-400,100,80)`, `far` at `(20000,15000,120,60)`. Camera starts fitted to `near` in an 800×600 view. Camera pans to `far` centre and back.
- Expected: `far` is hit at far camera centre; returning to start hits the same frame as initially; document JSON hash unchanged.
- Actual:
  - `boundsForPage` = `{x:-500, y:-400, width:20620, height:15460}`.
  - Camera centre after panning = `(20060.00000, 15030.00000)` (5-decimal tolerance), hit = `"far"`.
  - Returned camera equals start centre; hit at start equals hit before panning (`"near"`).
  - `toJson(document)` identical before/after; revision remains `1`.

## Negative test (Próba negatywna)

- Raw camera `{x: MAX+5000, y: -MAX-5000, zoom:1}`: `isCameraClamped=true`, `clampCamera` returns `{x: MAX, y: -MAX, zoom:1}`. Zoom 999 clamps to 8; NaN/Infinity coordinates clamp to 0.
- Camera at `x = MAX - 10`, object at `x = MAX - 200`:
  - Pan by `-1_000_000` clamps `x` to `MAX`; object screen position remains finite.
  - Another huge pan returns the identical clamped camera; object screen position is identical (no jump).
  - Movement from before the boundary is monotonic and within 10 world px, not a jump.
- Negative world centre via `centerCameraOn(view, -1_000_000, -2_000_000, 2)` round-trips through `screenToWorld` at view centre to `-1_000_000` (3-decimal tolerance).

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED09 cases: 2 pure camera/hit/hash tests = 2 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- The web canvas still uses the existing bounded Rust projection surface (`surfaceForPage`, `MAX_RENDER_SURFACE = 4096` CSS px; negative origin produces a warning and is clipped by the current renderer). Camera math, hit testing, selection and minimap work at arbitrary finite coordinates, but rendering a frame beyond 4096 px or in negative document space needs renderer surface-offset/tiling work in the renderer. OPEN: full infinite-canvas rendering in the Rust/WASM adapter.
- No browser visual check or camera trace recording; evidence is the automated coordinate/hit/hash test output. OPEN: human visual review in a browser.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
