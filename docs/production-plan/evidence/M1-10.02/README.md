# M1-10.02 — History compare, preview and restore

Verified V4 M1-10.02 against the existing RS03/RS04 durable history path. Two concrete gaps were fixed without adding state or storage:

- `HistoryDialog` compared only node counts from session log entries. `compareRevisionDocuments` in `apps/web/src/editor/history.ts` now compares actual stored document snapshots (nodes, tokens, components, page names, title/theme) read-only and reports only-current, only-selected and changed items, or an explicit missing-snapshot message.
- After reload/reopen, `openHistory` listed only the current revision, so durable past/future revisions were not shown or selectable in `Historia`. `openHistory(document, initialHistory)` now includes stored past/future target revisions through `DocumentStore.exportHistory()` (no duplicate storage), and `EditorSession.compareRevision` reads the current document, durable history snapshots and existing named-point snapshots without mutating the document, history cursor, autosave or IndexedDB.

Restore keeps core semantics: it pushes the current document onto past, clears future, creates a new monotonically numbered revision, still blocks on IndexedDB conflict, and authorizes through the core permission action `"undo"`. Named-point copy stays a separate project copy. The two pre-existing dirty parity JSON files were left untouched.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `6a10816564eb0fed07f1126cf68da46d77897dd4`.

- Focused tests:
  - `pnpm --filter web exec vitest run src/editor/editor.test.tsx` — 29 passed, including focused M1-10.02 coverage:
    - `opens history with durable stored snapshots and compares actual revision content`: stored past/future entries appear in order; compare detects added node and equal-node-count rename, and identical content across different revisions.
    - `compares stored snapshots read-only, restores A as C, and keeps B reachable after reopen`: preview of A against B leaves revision, document, autosave state and stored history unchanged; restore A creates revision 3 with B still stored with the same node id; after reopen from durable storage `Historia` lists revisions 1, 2 and 3, preview of B is read-only, restoring B creates revision 4 with intact content, and undo returns C as revision 5.
    - `keeps history preview read-only and blocks restore when the permission hook denies undo`: denied restore shows `To polecenie jest zablokowane dla bieżącej roli.` and changes neither document nor stored history.
  - Existing conflict test remains green (`refuses restore while an IndexedDB tab conflict is open and keeps the local document`), and the existing named-point copy/undo tests remain green.
  - `pnpm --filter web exec vitest run src/storage/storage.test.ts` — 50 passed (RS03/RS04 durable history, journal and named-point paths).
- `pnpm run lint`, `pnpm run typecheck` (workspace lint/typecheck alias) and `pnpm run build` — passed.
- Browser proof: `node docs/production-plan/evidence/M1-10.02/browser-smoke.mjs`
  - Serves production `apps/web/dist` on `127.0.0.1` with real `lh_adapter.wasm`; no account, external requests, console/page errors, failed URLs or static misses.
  - Ordinary route: `/projects` → `/projects/new` → `/p/:projectId/plan` → `/p/:projectId/design/overview`.
  - A is empty revision 1; creating `Frame 1` gives B at revision 2 with durable past A (`bNodeId` captured).
  - Compare A vs B in `Historia` showed `Porównanie: bieżąca rewizja 2 (1 węzłów) i rewizja 1 (0 węzłów). Tylko w bieżącej: Frame 1...`; after waiting 700 ms (beyond autosave debounce), revision, document and durable history in IndexedDB were unchanged.
  - Restore A created new revision 3 (`Przywrócono rewizję 1 jako nową rewizję 3.`) with no nodes; durable past kept B rev 2 with the same `Frame 1` node id.
  - Real browser process restart (persistent context closed, then relaunched on same profile): C at revision 3 reopened, `Historia` listed durable revisions 1, 2 and 3 with no legacy-history warning; preview of B rev 2 showed `Tylko w wybranej: Frame 1...` and remained read-only after another 700 ms.
  - Restore B from durable history created revision 4 with the original `Frame 1` node id; opening a named point created a separate revision-1 copy project with no history while the original project/history stayed identical; `Cofnij` after reopening the original created revision 5 with C content (no `Frame 1`) and kept B rev 4 in durable future.
  - Result: [report.json](report.json).
  - Screenshots: [compare A/B](screenshots/01-history-compare-a-vs-b.png), [A restored as C rev 3](screenshots/02-restored-a-as-c-revision-3.png), [durable history after restart](screenshots/03-after-restart-durable-history.png), [B preview after restart](screenshots/04-after-restart-compare-b-preview.png), [B restored as rev 4](screenshots/05-restored-b-as-revision-4.png), [undo returns C rev 5](screenshots/06-undo-after-restore-returns-c.png).

## Scope notes

This evidence covers M1-10.02 only. It does not mark the broader M1-12 gate (or parent M1-10 beyond this item) complete. The project uses synthetic local test data; no real user project data or external service is used.
