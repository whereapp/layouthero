# M1-09.04 — Unified creation of frame, text, rectangle and ellipse

Verified the existing `CanvasViewport` creation flow against V4 M1-09.04; no production-code gap was found. All four tools already share `commitCreatedNode`, previewed and committed `CreateNode` batches, target the active page, and cancel pointer drafts with Escape. The change adds focused regression tests and Chromium evidence only.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `041af8796526c067f8aa563b2c35344bd2d44d31`.

- Focused tests: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx src/editor/editor.test.tsx` — 78 passed, including 2 new M1-09.04 tests:
  - `canvas.test.tsx`: toolbar activation for all four tools; stationary and dragged pointer drafts cancelled with Escape leave no node, revision change or command; shortcuts activate each tool; each pointer drag commits once with one preview/command call and one node.
  - `editor.test.tsx`: the normal project route cancels pointer drafts for all four tools with Undo still disabled; shortcut commits on Page 1 advance the revision once each; `Nowa strona` routes all four creations to Page 2 only; switching pages preserves each page's rows and revision.
- `pnpm run typecheck` — passed (workspace lint/typecheck).
- `pnpm run build` — passed.
- Browser proof: `node docs/production-plan/evidence/M1-09.04/browser-smoke.mjs`
  - Serves production `apps/web/dist` on `127.0.0.1` with real `lh_adapter.wasm` (`6,388,521` bytes); no external requests, console/page errors, failed URLs or static misses.
  - Ordinary route: `/projects` → `/projects/new` → `/p/:projectId/plan` → `/p/:projectId/design/:pageId` (canonical Page 1 route), then Page 2 via `Nowa strona`.
  - All four toolbar buttons (`Frame (F)`, `Prostokąt (R)`, `Elipsa (O)`, `Text (T)`) were activated. For both stationary and dragged pointer drafts, Escape before pointer-up showed `Preview cancelled.`, left zero tree rows, unchanged revision `1` and disabled `Cofnij`.
  - Keyboard shortcuts `f`, `r`, `o`, `t` activated each tool; pointer drags committed once each in positive page coordinates inside the page: revisions `1→2→3→4→5`, four rows, four preview/command commits, `Cofnij` enabled.
  - `Nowa strona` created and routed to Page 2. Toolbar and shortcut activations created four nodes on Page 2 only (`6→7→8→9→10`), with node IDs disjoint from Page 1. Switching to Page 1 preserved its four rows; switching back preserved Page 2's four rows; revision stayed `10`.
  - Inline text editing: real typing of `frotvh`, `Control+Z` and CDP IME composition (`にほん` → `日本`) stayed in the textarea, kept `Select (V)` active, opened no draft, changed no nodes and kept revision `10`. Escape cancelled the inline draft and restored canvas focus.
  - Layer filter `<input>`: typing `frotvh` and `Control+Z` stayed local, kept `Select (V)` active, kept total layers at 4 and left revision `10`; clearing restored all rows.
  - Result: [report.json](report.json).
  - Screenshots: [frame draft before Escape](screenshots/01-frame-draft-before-escape.png), [clean after pointer cancel](screenshots/02-pointer-cancel-clean.png), [all four tools committed](screenshots/03-all-tools-committed.png), [Page 2 routed creations](screenshots/04-page2-routed.png), [Page 1 preserved](screenshots/05-page1-preserved.png), [inline text/IME isolation](screenshots/06-inline-text-ime-isolation.png), [text input isolation](screenshots/07-input-isolation.png).

## Scope notes

This evidence covers M1-09.04 only. No broader M1-09 or M1-12 gate is marked complete. The two pre-existing dirty parity JSON files remain untouched and uncommitted.
