# ED18 — Strony i sekcje (M1-09, P1, Alfa)

## Metadata

- Card: `ED18` (`docs/production-plan/v4/ED.md`, M1-09, priority `P1`, stage `Alfa`)
- Base SHA: `9bae229` (`9bae2291f8510c094ba52bfc4557dddf5ac4be98`)
- Date: `2026-12-19`
- Schema format version: unchanged (`FORMAT_VERSION = 1`); optional `Page.sections` field added backwards-compatibly and stripped before Rust projection.

## Scope & Implementation Summary

1. **Document schema & validation (`packages/core/src/index.ts`)**:
   - Added `PageSection` (`id`, `name`, `frame_ids`) and optional `sections?: PageSection[]` on `Page`.
   - Enforced structural validation (`validateNodeStructure` / page section checks: unique section IDs, unique non-empty names, valid IDs) and strict graph integrity (`validateStrict`: section frames must exist on the same page, must have `kind === "frame"`, and cannot appear in more than one section).
   - Preserved Rust wire round-trip compatibility (`documentToRustWire`, `readRustPage`).

2. **Validated undoable commands (`packages/core/src/commands.ts`, `apps/web/src/editor/history.ts`, `apps/web/src/canvas/pageCommand.ts`)**:
   - Added `ReorderPage`, `DeletePage` (accepts optional `replacement_page`; refuses deleting the last page unless a replacement empty page is provided atomically), `CreateSection`, `RenameSection`, `DeleteSection`, and `SetSectionFrames`.
   - Updated `DeleteNode` and cross-page `MoveNode` to prune deleted/moved frames from `page.sections`.
   - Updated `idExistsInDocument`, `collectTargetIds`, `computePreviewDiff`, and `OPERATION_LABELS`.
   - Added command builders `reorderPageCommand`, `deletePageCommand`, `validateSectionName`, `nextSectionName`, `createSectionCommand`, `renameSectionCommand`, `deleteSectionCommand`, `setSectionFramesCommand`.

3. **UI (`apps/web/src/editor/PageBar.tsx`, `apps/web/src/canvas/LayerTree.tsx`, `apps/web/src/canvas/CanvasViewport.tsx`, CSS)**:
   - `PageBar`: added page reordering (`← Strona`, `Strona →`, keyboard `Alt+ArrowLeft` / `Alt+ArrowRight`) keeping navigation pinned to `activePage.id.value`, and `Usuń stronę` which deletes the active page or atomically replaces the last remaining page with a safe empty `"Page 1"` and navigates to its new ID while announcing the replacement via `role="status"`.
   - `LayerTree`: added `<section className="lh-page-sections" aria-label="Sekcje strony">` to create, select frames of, rename, delete, and assign/unassign `frame` nodes to sections, plus section badges on tree items while keeping `role="treeitem"` exclusively on layer rows.
   - `CanvasViewport`: stripped editor-only `sections` from pages in `renderDocument` before Rust WASM `projectShapes` so Rust `scan_fields` never emits `UNSUPPORTED_FIELD`.

## Commands & Observed Test Results

```bash
pnpm run typecheck
# PASS (exit 0 across all workspace packages)

pnpm --filter @layouthero/core test
# Test Files  11 passed (11)
# Tests      151 passed (151)  (includes packages/core/src/ed18.test.ts: 3/3)

pnpm --filter web exec vitest run src/canvas/pageCommand.test.ts src/App.test.tsx
# Test Files  2 passed (2)
# Tests      49 passed (49)   (pageCommand.test.ts 6/6, App.test.tsx 43/43)

pnpm --filter web exec vitest run --testTimeout=30000 src/editor/editor.test.tsx
# Test Files  1 passed (1)
# Tests      30 passed (30)   (ran standalone under load average ~38; earlier combined run timed out at 5000ms)
```

## Acceptance & Negative Verification Matrix

| Case | Input / Action | Expected | Actual |
| --- | --- | --- | --- |
| Reorder & reopen active page (`Odbiór`) | Create Page 2, switch to Page 1 (`page1Id`), reorder Page 1 right (`[page2Id, page1Id]`), save & reopen `/design/${page1Id}` | Active page stays `page1Id` (`aria-current="page"`) at index 1 with sections intact | Verified in `editor.test.tsx` (`ED18: reorders pages keeping active page ID after reopen...`) and `ed18.test.ts` |
| Page sections (`Zakres`) | Create `"Sekcja 1"` grouping Frame 1, rename to `"Sekcja Hero"`, assign/unassign frames, delete section & undo | Section state persists across save/reopen, cleans up on `DeleteNode`/`MoveNode`, undoes atomically | Verified in `ed18.test.ts`, `pageCommand.test.ts`, and `editor.test.tsx` |
| Delete last page (`Próba negatywna`) | Core `DeletePage` without replacement on 1-page doc; UI click `Usuń stronę` on last page | Core rejects last-page deletion; UI replaces with safe empty `"Page 1"`, sets active page to new ID, `undo` restores old page | Verified in `ed18.test.ts`, `pageCommand.test.ts`, and `editor.test.tsx` |

## Limitations & OPEN Gates

- Page reorder and page deletion UI controls are rendered inside `PageBar` (`apps/web/src/editor/PageBar.tsx`) using explicit buttons and `Alt+ArrowLeft`/`Alt+ArrowRight`; pointer drag-and-drop reordering of page tabs is not implemented (keyboard/button accessible flow only).
- Full Playwright browser e2e suite against a live browser was not part of this step (jsdom/React Testing Library integration + real IndexedDB repository tests ran).
- Full workspace `pnpm test` across all packages is deferred to final card sign-off.
