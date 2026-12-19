# ED06 — Inteligentne powielanie

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/duplicate.ts`
  - `inferDuplicateOffset` reuses the last offset only while the selection still equals the copies and the document revision did not change. A selection change or any document mutation resets to `{x: 24, y: 0}`.
  - `duplicateSelectionCommand` clones the selected subtrees with fresh IDs in one `CreateNode` batch (one undoable command) and preserves children/parent links.
- UI: `CanvasViewport.tsx` (`Duplicate` toolbar button, `Ctrl/Cmd+D`, status report) with `duplicateMemoryRef`; additive edit only.

## Acceptance (Odbiór)

- Input: root rect at `x=10, y=20`, selection `["item"]`, selected again after every duplicate.
- Sequence of 3 duplicate commands through `DocumentStore.applyBatch`.
- Expected: copies at `x=34`, `x=58`, `x=82`, y stays `20`.
- Actual: `xs = [34, 58, 82]`; 4 nodes total with 4 unique IDs; one `store.undo` removes only the last duplicate and leaves `[10, 34, 58]`.
- UI test: `Ctrl+D` three times yields node x positions `[10, 34, 58, 82]`, revision 4, one undo leaves `[10, 34, 58]`.

## Negative test (Próba negatywna)

- Input A: memory `{selectionIds:["copy"], revision:8, offset:{x:48,y:12}}`.
  - Same selection + same revision: offset `{48, 12}` (reused).
  - Selection changed to `["other"]`: default `{24, 0}`.
  - Revision changed to `9`: default `{24, 0}`.
- Input B: command sequence with seeded offset `{48, 12}` (copy at `x=58`), then rename the copy (revision bump), then duplicate again.
  - Expected: old vector canceled, default `{24, 0}` used, next copy at `x=82`.
  - Actual: `second.offset === {x: 24, y: 0}`, next copy at `x=82`.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED06 cases: 3 pure tests + 1 UI test = 4 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- UI behavior was tested in jsdom only; no real-browser visual check or screen recording was made (no Chrome available in this environment). OPEN: human visual/accessibility review in a browser.
- Duplicate always appends the copy at the end of its parent/root list; it does not insert directly after the source in z-order. Not required by the card acceptance.
- Locked or hidden selected layers are refused with a message rather than duplicated.
- Clipboard copy/paste is intentionally not part of this change (owned by another workstream).
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
