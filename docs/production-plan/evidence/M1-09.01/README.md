# M1-09.01 — Layer filter, keyboard reorder and locked ancestor

Adds an active-page layer filter with coherent ancestor context, keyboard reorder through the existing `MoveNode` command API, and lock/visibility enforcement in the layer tree. No document schema change.

## Implementation

- `LayerTree` filters nodes on the active page by name (case and diacritics insensitive). Matching descendants stay visible under their ancestor context even when a branch was collapsed. Clearing the filter restores the full tree and preserves the original expansion state.
- The filter input keeps focus while typing. Escape or `Wyczyść filtr` clears it and returns focus to the input. The tree keeps roving focus through `aria-activedescendant`; opening the mobile Layers drawer still focuses the tree through an explicit autofocus target.
- `Alt+ArrowUp` and `Alt+ArrowDown` build `moveNodeOrderCommand` at `canonical sibling index ± 1`, send it through preview and the existing command handler, and keep focus on the moved row. Nonmatching and hidden siblings remain in the canonical `parent.children` / `ordered_root_ids` arrays.
- Nodes with a locked ancestor (and otherwise blocked rows) report the shared selection-block reason and do not emit a preview or command.
- `Design` passes the existing `onPreview` and `onCommand` handlers to the layer tree in both the desktop panel and the mobile drawer.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `ab25f6d608e2e3cc27022231b51fd0a9b2871e06`.

- Browser proof: `node docs/production-plan/evidence/M1-09.01/browser-smoke.mjs`
  - Serves the production `apps/web/dist` build with the real `lh_adapter.wasm` (`6,388,521` bytes).
  - Uses the synthetic `Mobile Companion Flow` starter kit through `/projects` → `/projects/new` → `/p/:projectId/design/:pageId`.
  - Filters `Title`: shows `Mobile Screen` → `Welcome Card` (context ancestors) → `Welcome Title`; hides `Device Illustration`; count is `Pokazano 3 z 7 warstw`; filter input retains focus.
  - Moves the nested `Welcome Title` with `Alt+ArrowUp` while focused in the filtered tree. Status is `Moved Welcome Title backward.`; focus and `aria-activedescendant` stay on the moved row.
  - Clears the filter and asserts the exact canonical order: `Mobile Screen`, `Welcome Card`, `Welcome Title`, `Device Illustration`, `Feature Highlights`, `Feature Item`, `Get Started CTA`. The nonmatching sibling `Device Illustration` is preserved after its reordered sibling.
  - Uses `Control+z` and `Control+Shift+z` to verify undo restores `Device Illustration` before `Welcome Title`, and redo restores the reordered array.
  - Locks `Welcome Card` in the Inspector, filters again, and presses `Alt+ArrowDown` on disabled `Welcome Title`. Status is `Welcome Title is under a locked ancestor.`; no order change occurs and focus stays in the tree.
  - Reopens the saved project from `/projects` and confirms the persisted order with the reordered children plus the `locked` flag on `Welcome Card`.
  - Checks no unexpected console errors, page errors, failed responses or static misses. Result: [chromium-smoke-report.json](chromium-smoke-report.json).
  - Screenshots: [filtered and reordered](chromium-layer-filter.png) and [reopened project with persisted order and lock](chromium-layer-reopened.png).
- Focused unit/integration tests: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx` — 43 passed, including 3 new M1-09.01 tests for filter ancestry/focus, canonical nested reorder with preserved nonmatching siblings and undo/redo, and locked-ancestor blocking at both preview and command boundaries.
- `pnpm run typecheck` (runs workspace lint/typecheck) — passed.
- `pnpm run build` — passed.

## Scope notes

This evidence covers task M1-09.01 only. It does not mark the parent M1-09 or the broader M1-12 gate complete. The starter kit is a synthetic local fixture; no real user project data or external service is used.
