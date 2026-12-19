# ED11 — Głęboki wybór

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/deepSelect.ts`
  - `deepHitStack`: all painted objects under a point from topmost painted to bottom; skips hidden objects and descendants of hidden ancestors; keeps locked objects/descendants with `locked: true`, `blockedReason` and `selectable: false`.
  - `nextDeepHit`: next selectable object below the current selection in the stack.
  - `enterGroupHit`: enter the selected group and pick the topmost selectable descendant under the point.
  - `exitSelectionToParent`: Esc returns to parent(s) or clears at page roots.
  - `deepestSelectableHit`, `selectionAncestry`.
- UI: `CanvasViewport.tsx`
  - Alt+click / double click uses `enterGroupHit` or `nextDeepHit`.
  - `Objects under cursor` group lists hit-stack buttons; locked entries are disabled and labelled with the reason; hidden entries are absent.
  - Escape exits one parent level before clearing selection.

## Acceptance (Odbiór)

- Input: nested `Group A -> Group B -> Group C`, with `Target` inside Group C and overlapping point `(20,20)`; also hidden and locked children under Group C.
- Expected: list of objects under cursor reaches the bottom object under three overlapping groups; Esc returns to parent.
- Actual pure test:
  - Stack order `["locked-child", "target", "group-c", "group-b", "group-a"]`.
  - `nextDeepHit`: `[] -> target -> group-c -> group-b -> group-a -> null`.
  - `deepestSelectableHit` = `group-a`; `enterGroupHit(group-a)` = `target`, `enterGroupHit(group-c)` = `target`, off-shape point returns `null`.
  - `exitSelectionToParent`: `target -> [group-c]`, `group-c -> [group-b]`, `group-a -> []` (`exited:false`).
- Actual UI test:
  - Pointer click at `(20,20)` selects `target` and renders `Objects under cursor` buttons in order `["Locked child, rect, locked", "Target, rect", "Group C, group", "Group B, group", "Group A, group"]`.
  - Esc sequence selection IDs: `target -> group-c -> group-b -> group-a -> cleared`.
  - Alt+click from `target` selects `group-c`; selecting `Group A` then Alt+click enters the group and selects `target`.

## Negative test (Próba negatywna)

- Hidden child: `hidden-child` (visible false) is absent from the hit stack and absent from the UI list; a child under a hidden group is also skipped (stack reduced to `["group-b","group-a"]`).
- Locked child: present in stack/list with `locked: true`, `blockedReason: "locked"`, `selectable: false`; UI button is disabled and aria-label ends with `, locked`.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED11 cases: 2 pure tests + 1 UI test = 3 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- UI tested in jsdom only; no browser visual check or screen reader pass. OPEN: human keyboard/accessibility review in a browser.
- Deep hit testing uses scene boxes (no rotated-shape hit math beyond existing selection helpers).
- The objects-under-cursor list updates on canvas pointer down; it is not a hover tooltip.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
