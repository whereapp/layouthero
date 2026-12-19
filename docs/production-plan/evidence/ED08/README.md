# ED08 — Znajdź i zamień

## Base

- Worktree branch: `t3/ed06-ed12-canvas-editing`
- Worktree HEAD at start of work: `6ea007c66d6688a85d3f002c241c62e70cd2061d`
  (correction: `65236f3` is NOT an ancestor of `6ea007c`; the work was written on `6ea007c` and cherry-picked onto `65236f3` on branch `v4/integration`, resolving two conflicts in `CanvasViewport.tsx` (marquee uses `hitSceneNodes` + `marqueeMode`) and `canvas.css` (both blocks kept). After that: `pnpm run typecheck` exit 0; `pnpm test` all packages pass except two `apps/web` timeouts under load average 18, which pass when rerun alone (42/42).)
- Node `v22.23.5`, pnpm `9.15.0`

## Implementation

- Pure logic: `apps/web/src/canvas/findReplace.ts`
  - `planFindReplace` scans layer `name` and text `characters` in scopes `page`, `selection`, `project`, with selectable `fields` and case sensitivity; blocked matches include reason (`locked`, `hidden`, ancestor reasons).
  - `replaceMatches` is literal containment replacement; only `characters` changes, all other `TextBody` fields (`font_size`, `font_id`, extra keys) stay unchanged.
  - `findReplaceCommand` accepts `expectedRevision`; if it differs from the current document revision, it recomputes hits against the current document before building the batch (`recalculated: true`).
  - All node updates are combined into one batch (one undo step). Empty query, no matches or all-blocked return `ok: false`.
- UI: `FindReplaceDialog.tsx` (search, replacement, scope select, layer names/text content checkboxes, match case, counts and blocker lists, Replace all/Cancel) wired from `Design.tsx` via `Find & replace…`.

## Acceptance (Odbiór)

- Input: 4 text layers, each containing `Hello`; layer `t4` is locked; layers `t1`..`t3` are editable (`t1` has extra formatting `font_size: 22`, `font_weight: 700`). Query `Hello`, replacement `Cześć`, scope page, field text.
- Expected: 4 matches, 1 blocked, 3 replaced; formatting preserved.
- Actual: plan `totalOccurrences=4`, `replaceableOccurrences=3`, `blockedOccurrences=1`, blocked entry `{nodeId:"t4", reason:"locked"}`; batch has 3 operations; `t1.text` becomes `{characters:"Cześć world", font_size:22, font_id:"inter-regular-4.0", font_weight:700}`, `t2`/`t3` replaced, `t4` unchanged `"Hello locked"`; one undo restores `"Hello world"`.
- UI test confirms counts `Matches: 4; replaceable: 3; blocked: 1`, replaceable/blocked lists, Apply result and single undo.

## Negative test (Próba negatywna)

- Stale revision: plan at revision 1 has 2 hits (`a:"cat"`, `b:"cat"`). Layer `b` is edited to `"bird"` (new revision). `findReplaceCommand` called with `expectedRevision=1` and the current document returns `recalculated: true`, plan revision equals current revision, batch `expected_revision` equals current revision, `replacedCount=1`; after apply `a` is `"dog"` and `b` stays `"bird"`.
- All hits blocked: command `ok: false` with message about locked/hidden layers; revision remains 1 and text unchanged.
- No matches in UI: summary `0/0/0`, Replace all disabled, revision unchanged.

## Unicode evidence

- `replaceMatches("Café — 日本語 😀", "日本", "にほん")` → `"Café — にほん語 😀"`, count 1.
- `replaceMatches("😀😀", "😀", "★", true)` → `"★★"`, count 2.
- Selection scope detects both name and text hit on `u1` (`u1:name`, `u1:text`); project scope finds matches on page 2 as well; command replaces Unicode text while keeping name unchanged.

## Tests run (real output)

```
$ pnpm --filter web exec vitest run src/canvas/editing.test.ts src/canvas/editing.ui.test.tsx
 ✓ src/canvas/editing.test.ts (17 tests)
 ✓ src/canvas/editing.ui.test.tsx (8 tests)
 Test Files  2 passed (2)
      Tests  25 passed (25)
```

ED08 cases: 4 pure tests + 2 UI tests = 6 passed.

```
$ pnpm run typecheck
TYPECHECK_EXIT:0

$ pnpm test
TEST_EXIT:0
15 workspace projects: 43 test files, 552 passed, 23 skipped
```

## Limitations and open gates

- Matching is literal substring (no regex or whole-word options); case-insensitive mode exists but was only covered indirectly by implementation, not a dedicated test.
- Project scope scans document pages; component-library nodes are not included.
- UI tested in jsdom only; no browser visual check. OPEN: human visual review.
- Tracker `#2` / maintainer sign-off not updated per task rules. OPEN: maintainer review.
