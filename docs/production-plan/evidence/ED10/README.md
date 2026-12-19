# ED10 — Minimapa

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/minimap.ts` (`minimapModel`)
  - Builds a world-to-minimap transform from visible root boxes (scene boxes when present, document geometry otherwise).
  - Returns minimap-space frame rectangles and the current viewport rectangle; provides `worldToMap` / `mapToWorld`.
  - Returns `null` for an empty page, zero-size boxes, zero-size map, or non-positive scale (no division by zero).
- UI: `Minimap.tsx` rendered inside `CanvasViewport` with `role="application"`, `aria-label="Minimap navigation"`, `tabIndex=0`, `aria-keyshortcuts`, visible focus CSS, simplified frame elements and viewport rectangle. Click/tap centres the view on the clicked world point; Arrow keys pan by 10% of world bounds; Home fits the page. Hidden completely when the model is `null`.

## Acceptance (Odbiór)

- Input: frame A `(0,0,100,100)`, frame B `(10000,8000,200,100)`, 800×600 view, camera centred on B at `(10100,8050)` zoom 1, minimap 168×112 with padding 6.
- Expected: viewport centre on the minimap maps back to the frame centre; clicking B on the minimap centres the view on B.
- Actual:
  - Frame rects include IDs `["a","b"]`; B rect width > 0.
  - Minimap viewport centre maps to `(10100.00, 8050.00)` (2-decimal tolerance).
  - Clicking B centre map point and calling `centerCameraOn` yields camera viewport centre `(10100.00, 8050.00)` (2-decimal tolerance).
- UI test with frames A `(0,0,100,100)` and B `(3000,2000,200,100)` in a 640×400 view:
  - Minimap renders 2 frames; pointer down at B's minimap position gives camera centre `(3100, 2050)` (rounded check `toBeCloseTo(..., 0)`).
  - `ArrowRight` increases camera x by `3200 * 0.1 = 320` (rounded check `toBeCloseTo(..., 0)`).

## Negative test (Próba negatywna)

- Empty page (`ordered_root_ids: []`, no nodes): `minimapModel` returns `null`.
- Zero-size node / zero-size scene box: returns `null`.
- Zero map size (`width:0, height:0`): returns `null`.
- UI test renders a canvas with an empty page: no element with role `application` and name `Minimap navigation`; document text contains no `NaN`.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED10 cases: 2 pure tests + 1 UI test = 3 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- Card evidence asks for a recording („Nagranie”). No screen recording or browser visual check was produced in this environment (Chrome not available); evidence is automated DOM/unit test output. OPEN: browser screen recording and visual/focus-state review by a human.
- Minimap shows top-level root boxes only, not nested children; viewport rectangle can extend past minimap edges and is clipped by CSS overflow.
- Rendering beyond 4096 px is still bounded by the existing renderer surface (same open gate as ED09); minimap math itself handles arbitrary finite coordinates.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
