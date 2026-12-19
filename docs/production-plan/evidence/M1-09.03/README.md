# M1-09.03 — Ordinary canvas inline editing for existing text

Adds inline editing for an existing text layer directly on the canvas, with pointer and keyboard entry, a camera-positioned multiline textarea, local draft state, one canonical previewed `UpdateNode.text` commit, Escape cancel, focus return, and existing lock/visibility/ancestor protections. No document schema change.

## Implementation

- `InlineTextEditor` in `apps/web/src/canvas/InlineTextEditor.tsx` renders a focused multiline `<textarea>` inside the canvas overlay. Its position and size use `worldToScreen(camera, rect.x, rect.y)` and `camera.zoom`, and it carries the active page ID and world/camera data attributes.
- Opening paths in `CanvasViewport`:
  - Pointer double-click on a painted text layer with the Select tool, using the existing `topmostSelectable` hit test.
  - Keyboard Enter on a focused canvas with one selected text layer, using the existing `selectionBlock` check.
- Draft text, paste, newline, emoji, Polish Unicode and IME composition stay in local React state. No preview or command runs while typing or composing. Plain Enter inserts a newline; Control/Cmd+Enter or the accessible `Zatwierdź tekst` button commits; Escape cancels. IME composition defers commit and Escape during composition does not cancel the session.
- Commit reuses `updateNodeCommand` with `{ text: { ...existing, characters, font_size, font_id } }`, calls `onPreview` once and then `onCommand` once, and keeps the editor open with the draft and an accessible error if preview or command fails. Unchanged text closes without a command. Existing `selectionBlock` checks block locked, hidden, and ancestor-protected layers before opening and again before commit.
- On success or cancel, focus returns to the canvas. Page changes close the editor without writing. Pointer, wheel and keyboard events inside the editor are isolated; `isIsolatedKeyEvent` also treats descendants of `[data-inline-editor]` as isolated so editor shortcuts do not fire while focus is on the commit/cancel buttons.
- `canvas.css` adds the inline editor, label, textarea and action styles with `pointer-events: auto`, `user-select: text` and `touch-action: auto`.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `deb8ed3a6c279299ab4b1901274f993d34a29d1c`.

- Focused tests: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx -t "M1-09.03"` — 5 passed.
  - Pointer double-click opens the editor with camera/active-page positioning; IME and draft stay local; one commit; reopen and undo/redo preserve text.
  - Keyboard Enter opens; tool/undo shortcuts are isolated; Escape cancels without a revision change; Control+Enter commits once and returns focus.
  - Locked, hidden, locked-ancestor and hidden-ancestor text layers cannot open or commit; a layer locked mid-edit cannot commit.
  - Preview and command failures keep the local draft and retry commits once.
  - Changing the active page closes the editor without writing.
- Canvas and editor suites: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx src/editor/editor.test.tsx` — 76 passed.
- `pnpm run typecheck` — passed (workspace lint/typecheck).
- `pnpm test` — passed across workspaces.
- `pnpm run build` — passed.
- Browser proof: `node docs/production-plan/evidence/M1-09.03/browser-smoke.mjs`
  - Serves production `apps/web/dist` on `127.0.0.1` with real `lh_adapter.wasm` (`6,388,521` bytes), no external requests, no console/page errors, no failed URLs or static misses.
  - Ordinary product routes: `/projects` → `/projects/new` → `/p/:projectId/plan` → `/p/:projectId/design/:pageId`; reopened the saved project through `/projects` and `/design/overview` afterward.
  - Created one text layer through the toolbar, selected it, and double-clicked it on the canvas. The focused textarea opened at the camera-scaled node position, with the active page ID and world bounds matching the selection.
  - Real Chromium input: `keyboard.insertText` for Polish text, Enter for a newline, `keyboard.insertText` for emoji, real clipboard `Control+V` paste, and CDP `Input.imeSetComposition` / `Input.insertText` for Japanese IME composition. The draft contained Polish Unicode, newline, emoji, pasted text and IME text while the Inspector committed value stayed empty and the revision stayed `2`.
  - Escape cancelled the draft; the editor closed, focus returned to the canvas, the revision stayed `2`, and the committed text stayed empty.
  - Reopened with keyboard Enter, pasted the final multiline text, and clicked `Zatwierdź tekst`. Revision advanced once from `2` to `3`, focus returned to the canvas, and the Inspector showed the full final text.
  - Reopened the inline editor and confirmed the committed text was preserved; Escape did not change the revision.
  - Saved, navigated away, reopened the project, and confirmed the Inspector and inline editor both showed the final text. Undo restored the previous empty text and redo restored the final text.
  - Locked the layer in the Inspector and double-clicked it: no editor opened, the revision stayed unchanged, and the canvas status reported `Tekst 1 is locked.`.
  - Result: [report.json](report.json).
  - Screenshots: [inline editor open](screenshots/01-inline-open.png), [local draft with input/paste/IME](screenshots/02-inline-draft.png), [cancelled](screenshots/03-cancelled.png), [before commit](screenshots/04-before-commit.png), [committed](screenshots/05-committed.png), [renderer diagnostics](screenshots/06-renderer-diagnostics.png), [reopened editor](screenshots/07-reopened-editor.png), [reopened project](screenshots/08-reopened-project.png), [undo/redo](screenshots/09-undo-redo.png), [locked layer blocked](screenshots/10-locked-blocked.png).

## Renderer limitation (honest report)

The document text preserves Polish Unicode, newline, emoji and IME characters, and the Inspector shows the full text after commit and reopen. The pinned renderer font chain (`inter-regular-4.0` with Noto Sans Hebrew and Amiri Arabic fallbacks) has no emoji or Han glyphs. In Chromium the renderer reported:

`MISSING_GLYPH (...): node ... has 3 missing glyph(s) (U+1F600, U+65E5, U+672C; script(s) Han, Other) in pinned font chain starting at inter-regular-4.0; rendered .notdef`

The canvas therefore paints `.notdef` boxes for the emoji and Japanese characters, while the document text remains intact. Polish Latin Extended characters render normally. This is an existing renderer font-chain limitation, not a text-editing data loss.

## Scope notes

This evidence covers task M1-09.03 only. It does not mark the parent M1-09 or the broader M1-12 gate complete. The project uses synthetic local test data; no real user project data or external service is used. The two pre-existing dirty parity JSON files remain untouched and uncommitted.
