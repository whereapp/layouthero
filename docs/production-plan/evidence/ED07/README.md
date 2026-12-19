# ED07 — Seryjna zmiana nazw

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/rename.ts`
  - `renderRenamePattern` supports `{n}` (padded index) and `{name}` (old name).
  - `planRename` computes preview entries in tree order (`paintOrder`), checks pattern/start/padding validation, and marks locked/hidden layers as blocked.
  - `renameLayersCommand` validates names through existing `updateNodeCommand` and returns one `UpdateNode` batch (one undo step). Empty result, unchanged names or all-blocked plans return `ok: false` and no mutations.
- UI: `BatchRenameDialog.tsx` (pattern, start index, zero padding, scope selection/page, live preview, keyboard-accessible `EditorDialog`, Apply/Cancel); wired from `Design.tsx` via the `Batch rename` button.

## Acceptance (Odbiór)

- Input: three layers `A`, `B`, `C` in tree order; selection passed in reversed order `["c","a","b"]` to verify tree order; pattern `Card-{n}`, start index `8`, padding `2`.
- Expected: names `Card-08`, `Card-09`, `Card-10`; single undo restores old names.
- Actual: batch has 3 operations, revision `1 -> 2`, names in tree order are `Card-08`, `Card-09`, `Card-10`; one `store.undo` restores `["A","B","C"]`.
- UI test: dialog preview shows `A → Card-08`, `B → Card-09`, `C → Card-10`; Apply yields the same names, revision 2, status `Renamed 3 layer(s)`; one undo restores old names.

## Negative test (Próba negatywna)

- Empty selection: command `ok: false`, names stay `["A","B","C"]`, revision unchanged.
- Invalid pattern without `{n}`: `planRename` returns `ok: false`.
- Unchanged result (`pattern "{name}"`): command returns `ok: false` (`Names are unchanged.`), Apply button disabled, old names kept.
- Cancel in dialog: dialog closes, old names and revision unchanged.
- Locked layer: marked `blockedReason: "locked"` in preview; other two rename, locked keeps old name; no mutation occurs until command is applied.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED07 cases: 2 pure tests + 2 UI tests = 4 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- UI tested in jsdom only; no browser visual check/recording. OPEN: human visual review.
- Blocked (locked/hidden) layers do not consume an index number; the index advances only for renamed layers.
- Scope is selection or page; project-wide rename is not offered by this card.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
