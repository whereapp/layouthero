# M1-09.02 — Type-aware common geometry inspector for mixed selection

Replaces the count-only multi-selection Inspector view with common geometry controls, accessible mixed values, and one atomic previewed batch. No document schema change.

## Implementation

- `updateNodesGeometryCommand` in `apps/web/src/canvas/nodeCommand.ts` builds one canonical `CanvasBatch` with `expected_revision` from the active document, deduplicated page-ordered `UpdateNode` operations, and only the changed geometry field in each patch. Width, height, X/Y not being edited, rotation, name, paint, layout, sizing and other fields stay unchanged.
- Validation runs for the entire selection before any batch is emitted: active page membership, no missing node, shared `selectionBlock` lock/visibility checks (including ancestors), supported inspector geometry kinds (`frame`, `rect`, `ellipse`, `text`), and existing geometry limits/finiteness.
- Auto-layout constraints are enforced both in the command builder and the UI: position X/Y is blocked when a parent has a non-`none` layout, and width/height is blocked when that axis is not `fixed`.
- `MultiSelectionInspector` in `apps/web/src/canvas/MultiSelectionInspector.tsx` exposes only the existing four common geometry fields (X, Y, Szerokość, Wysokość) for types that support geometry. Mixed values render empty with `placeholder="Różne"`, `data-mixed="true"`, a title, and an `aria-describedby` `Różne wartości` description. Locked/hidden or auto-layout-constrained fields are disabled with an explanation. Unsupported mixed types show no geometry controls.
- Every edit runs the existing `onPreview` before `onCommand`. Preview failure stops before the command; command failure leaves the document unchanged and shows an accessible error; invalid input never emits a preview or command. Escape clears the local draft. Single-selection Inspector behavior and settings are unchanged.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `a2010c40fb16d13acb823cf4fe201574c8d0da7c`.

- Focused unit/integration tests: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx -t "M1-09.02"` — 5 passed.
- Full canvas suite: `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx` — 48 passed (covers the new tests plus unchanged empty/multi ID exposure and single-inspector regressions).
- `pnpm run typecheck` — passed (workspace lint/typecheck).
- `pnpm test` — passed across workspaces.
- `pnpm run build` — passed.
- Browser proof: `node docs/production-plan/evidence/M1-09.02/browser-smoke.mjs`
  - Serves production `apps/web/dist` on `127.0.0.1` with real `lh_adapter.wasm` (`6,388,521` bytes), no external requests, no console/page errors, no failed URLs or static misses.
  - Ordinary product routes: `/projects` → `/projects/new` → `/p/:projectId/plan` → `/p/:projectId/design/overview`; reopened the saved project through `/projects` afterward.
  - Created two root rectangles and changed the first width in the existing single inspector to `80` while the second stayed `120`. Selected both via real canvas clicks; Inspector showed `2 warstw zaznaczonych.` with mixed X and Szerokość (`Różne`) and mixed accessible descriptions.
  - Failure atomicity: entered width `0` in the multi inspector. Alert showed `Frame is smaller than 1 CSS px.`, `aria-invalid="true"` was set, revision stayed `4`, and widths stayed `80`/`120`. Escape cleared the draft and error.
  - Exact X-only case: entered X `100`. Preview and command ran as one batch; revision advanced `4 → 5` and status showed `Zmieniono X dla 2 warstw.`. Both rects had X `100`; widths stayed `80` and `120`; Y `24` and height `80` were unchanged. The single inspector confirmed each node.
  - Single undo (`Control+z`) advanced revision `5 → 6` and restored both X positions to `24` and `168` in one step while keeping widths `80` and `120`. Redo restored both X `100` values; the reopened project persisted X `100`, Y `24`, heights `80`, and widths `80`/`120`.
  - Result: [report.json](report.json).
  - Screenshots: [mixed before](screenshots/01-mixed-before.png), [failure atomicity](screenshots/02-failure-atomicity.png), [X-only applied](screenshots/03-x-only-applied.png), [after single undo](screenshots/04-after-single-undo.png), [reopened project](screenshots/05-reopened.png).

## Scope notes

This evidence covers task M1-09.02 only. It does not mark the parent M1-09 or the broader M1-12 gate complete. The project uses synthetic local test data; no real user project data or external service is used. The two pre-existing dirty parity JSON files remain untouched and uncommitted.
