# M1-07.03 — Local project search, sorting and current first-page thumbnails

Implemented on top of `fix/recovery-ci` at `5a4785a` without touching the two pre-existing dirty parity files (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`).

## Changes

- **Local search and sorting** (`apps/web/src/projects/projectList.ts`, `apps/web/src/routes/Projects.tsx`):
  - Case- and Polish-diacritic-insensitive project title filtering (`zolty` matches `Żółty`).
  - Sort modes `Ostatnio zmienione`, `Nazwa: A–Z`, `Nazwa: Z–A` with deterministic tie-breakers.
  - Accessible toolbar (`Szukaj projektów`, `Sortowanie projektów`), live result count, clear button, Escape-to-clear, and a no-results empty state; the original empty-project state, CRUD actions, dialogs and keyboard behavior remain intact.
- **Real first-page WASM thumbnails** (`apps/web/src/projects/useProjectThumbnails.ts`, `ProjectThumbnail.tsx`):
  - Reuses the existing browser WASM renderer (`loadCanvasRenderer` → `projectShapes`) with no new engine or storage schema.
  - Re-opens durable IndexedDB summaries, verifies `projectId`, `documentId`, storage `revision` and `documentRevision` against the listed summary, then renders only the first page.
  - Thumbnail identity is `projectId:documentId:storageRevision:documentRevision`; rename/edit changes the key, drops cached old revisions and ignores stale async results.
  - Rendering is sequential with bounded surface dimensions (2048 px / 2,500,000 px), PNG byte cap (4 MiB) and renderer disposal on unmount. Empty first pages show `Pusta strona`; stale/missing/oversized/failed previews show an honest unavailable state (`Podgląd niedostępny` / `Nieaktualny podgląd`) without blocking project actions.
  - Responsive toolbar/card styles in `apps/web/src/index.css`, including 390 px layout and dark theme.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, Linux x64.

- Focused tests:
  - `pnpm --filter web exec vitest run src/projects/projectList.test.ts src/projects/useProjectThumbnails.test.tsx src/routes/Projects.test.tsx` — **3 files, 28 tests passed**.
    - Search/sort: diacritics, case, Polish title order, numeric ordering, immutable input, deterministic ties.
    - Thumbnail hook: first-page-only document, identity/revision validation, stale open result ignored, in-flight renderer result dropped on target change, WASM failure state, empty/oversized pages skip rendering, renderer disposal on unmount, stale durable record rejected.
    - Projects UI: search/sort/no-results/Escape/clear, ready thumbnail with identity/revision key, rename refreshes key and re-renders, unavailable preview keeps actions, blank first page does not load WASM.
- `pnpm run typecheck` (workspace lint alias) — passed.
- `pnpm run build` — passed (production `apps/web/dist` with `lh_adapter.wasm`).
- Browser proof: `node docs/production-plan/evidence/M1-07.03/browser-smoke.mjs` — **passed**, `ok: true`, 10 recorded steps, no external requests, console errors, page errors, failed URLs or server misses outside the intentional WASM failure step.
  - Created a blank archive project (preview `Pusta strona`, no fake thumbnail) and the main project.
  - Edited the first page in Design with an ellipse (revision 2), saved durable IndexedDB state, and verified the list thumbnail:
    - `120×120`, blue fill `rgb(59,130,246)` at `(72,72)`, transparent `(0,0)`/`(119,119)`, opaque bounding box `x=24,y=24,96×96`, 7232 exact blue pixels; thumbnail samples equal the editor's canonical WASM projection samples.
  - Renamed the project to `Żółty ekran M1-07.03` (storage/document revision 3): same project/document IDs, old thumbnail key removed, new key `projectId:documentId:3:3`, ready thumbnail equal to canonical content; keyboard Tab reached search, typing `zolty` returned only the new title and thumbnail, Escape cleared, title sort/no-results/clear verified.
  - Reopened, edited the first page with a second ellipse (revision 4), saved: thumbnail refreshed to `240×120` with two ellipses (`(72,72)` and `(192,72)` blue, bbox `x=24,y=24,216×96`, 14464 blue pixels), equal to canonical samples and different from revision 2.
  - Full list reload (`page.reload`), searched `zolty`: new title and revision 4 thumbnail returned with the current key; reverified actual pixels. Reopened the saved file in Design at revision 4 and matched canonical projection samples.
  - Intercepted `/lh_adapter.wasm` with HTTP 500: card showed visible `Podgląd niedostępny` (`status=unavailable`, `reason=renderer-unavailable`), no `<img>`, project actions intact; only expected failure recorded (`500 .../lh_adapter.wasm`).
  - Restored working WASM, verified 390×844 narrow layout with no horizontal overflow, and reloaded with saved dark theme; thumbnails were ready.
  - Result: [report.json](report.json).
  - Screenshots: [empty preview](screenshots/01-blank-project-empty-preview.png), [revision 2 thumbnail](screenshots/02-projects-thumbnail-rev2.png), [search after rename](screenshots/03-projects-search-renamed.png), [editor revision 4](screenshots/04-editor-first-page-rev4.png), [revision 4 thumbnail](screenshots/05-projects-thumbnail-rev4.png), [reloaded search](screenshots/06-projects-reloaded-search.png), [reopened revision 4](screenshots/07-project-reopened-rev4.png), [unavailable preview](screenshots/08-projects-thumbnail-unavailable.png), [narrow 390](screenshots/09-projects-narrow-390.png), [dark theme](screenshots/10-projects-dark.png).

## Scope notes and gaps

- Covers V4 `M1-07.03` only. It does **not** complete the broader M1-12 gate or K11; both remain pending.
- Thumbnails render only the first page at the page's natural surface size (bounded); they are not a full multi-page preview.
- Searching/sorting operates on the local durable summaries already loaded by the Projects page; there is no server-side or cross-device search.
- Existing parity file changes were present before this work and remain uncommitted; this change does not touch or commit them.
- No push, merge, publishing, paid service or subagent was used.
