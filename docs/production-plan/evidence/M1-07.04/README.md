# M1-07.04 — Project duplication, restorable trash and occupied-name restore

Implemented on `fix/recovery-ci` at `4447a6b` without touching the two pre-existing dirty parity files (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`).

## Changes

- **Atomic duplication** (`apps/web/src/storage/indexedDbRepository.ts`, `apps/web/src/storage/types.ts`):
  - `duplicateProject` runs in one IndexedDB readwrite transaction with a source-revision CAS check. It validates the source document and every referenced asset, then creates a fresh project ID, fresh document ID, fresh checkpoint and storage/document revision `1`.
  - Referenced assets are copied with keys in the new project namespace and identical bytes/metadata. History, named points, journal and app preferences are intentionally not copied.
  - Project titles get an automatic unique ` (kopia)` suffix or numeric suffix (` (kopia) 2`, …) without overwriting an existing title.
- **Restorable trash** (IndexedDB version 5, new `trash` object store):
  - `moveProjectToTrash` atomically removes the active project/checkpoint/asset/history/journal rows and stores the complete snapshot in `trash`, keyed by `projectId` with `trashRevision`.
  - `listTrash`, `restoreProjectFromTrash` and `deleteTrashedProject` support trash viewing, restore and explicit permanent deletion.
  - Restore runs in one transaction with a `trashRevision` CAS check. It validates the snapshot, refuses an occupied active project ID with `REVISION_CONFLICT` (`ACTIVE_PROJECT_ID_OCCUPIED`) without overwriting, and automatically assigns a unique title (` (przywrócony)` / numeric suffix) when only the title is occupied. Restored content/assets are preserved; storage/document revisions advance on forced rename and history metadata follows.
  - The existing hard `deleteProject` API remains available with its existing semantics; the Projects UI now moves projects to trash instead of hard-deleting them.
- **Projects UI** (`apps/web/src/routes/Projects.tsx`, `apps/web/src/hooks/useProjects.ts`, `apps/web/src/index.css`):
  - Added `Duplikuj projekt` action and focused drawer dialog (Escape cancels).
  - Existing delete dialog now confirms `Przenieś do kosza`; added trash section with `Przywróć`, permanent-delete confirmation dialog, empty-trash state and success notices.
  - Existing project CRUD, search, sorting, thumbnails, rename and recovery-export controls remain intact.
- **Settings scope**: the current M1-07 model has no per-project settings record or panel, only global chrome preferences in `localStorage` (`layouthero:preferences-v1`). Duplicate, trash, restore and permanent delete leave those global preferences unchanged. No fake per-project settings schema was added.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, Linux x64.

- Focused tests: `pnpm --filter web exec vitest run src/storage/storage.test.ts src/hooks/useProjects.test.ts src/routes/Projects.test.tsx` — **3 files, 81 tests passed**.
  - Storage: atomic duplicate/new IDs/copied referenced assets/original untouched/CAS; missing-asset and quota rollback; trash move/restore exact snapshot and journal/CAS; occupied-title restore, occupied-ID refusal and permanent trash delete.
  - Hook: duplicate, trash, occupied-name restore, permanent delete and invalid-ID duplicate error.
  - Projects UI: duplicate, preferences unchanged, original/occupier unchanged, move to trash, create occupier with the same title, restore to unique title with preserved document content, permanent trash delete with confirmation.
- `pnpm run typecheck` (workspace lint alias) — passed.
- `pnpm run build` — passed (production `apps/web/dist` with `lh_adapter.wasm`).
- Browser proof: `node docs/production-plan/evidence/M1-07.04/browser-smoke.mjs` — **passed**, `ok: true`, 7 recorded steps, no external requests, console errors, page errors, failed URLs or server misses.
  - Changed real app preferences in Settings UI to dark + compact; no project ID/preferences changed after duplicate, trash move, restore, reload or permanent delete.
  - Created a starter-kit project with a referenced SVG asset in version-5 IndexedDB (`assets`, `checkpoints`, `history`, `journal`, `projects`, `trash`).
  - From the Projects UI: duplicate dialog input received focus, Escape cancelled without changes, confirmation created `Projekt M1-07.04 (kopia)` with new project/document IDs, copied referenced asset bytes under the new asset key, preserved document node IDs/names, created only one fresh checkpoint key, omitted history/journal, and left raw original records and preferences byte-for-byte unchanged.
  - Moved the copy to trash through the confirmation drawer; active rows disappeared, the complete snapshot appeared in `trash`, the original was unchanged, and the 390 px layout had no horizontal overflow.
  - Created an active occupier with the same title through the real New Project UI; restoring gave `Projekt M1-07.04 (kopia) (przywrócony)` at storage/document revision `2` with preserved node IDs/names and copied asset bytes, while occupier and original records stayed unchanged.
  - Full reload kept three active projects with the restored title/revisions and unchanged settings.
  - Moved the restored copy to trash again; permanent-delete cancel kept it, confirmation deleted only that copy and left both active projects and preferences intact.
  - Result: [report.json](report.json).
  - Screenshots: [source](screenshots/01-projects-source.png), [duplicated](screenshots/02-projects-duplicated.png), [copy in trash](screenshots/03-copy-in-trash.png), [trash narrow 390](screenshots/04-trash-narrow-390.png), [restored occupied name](screenshots/05-restored-occupied-name.png), [reloaded](screenshots/06-restored-reloaded.png), [permanent delete empty trash](screenshots/07-permanent-delete-empty-trash.png).

## Scope notes and gaps

- Covers V4 `M1-07.04` only. It does **not** complete the broader M1-12 gate or K11; both remain pending.
- No dedicated per-project settings model/panel exists in this slice; only global app preferences are verified untouched. Future per-project settings will need explicit copy/isolation behavior.
- Restoring when the active project ID itself is occupied refuses safely (`ACTIVE_PROJECT_ID_OCCUPIED`) instead of reassigning IDs; occupied title is restored with a unique name.
- Forced rename on restore keeps journal bytes and advances revisions; the journal is not replayed on next open because its base revision changed (`replayed=false`), while document content and assets are preserved.
- Trash UI supports per-item restore and permanent delete, not bulk empty-trash or trash search.
- Existing parity file changes were present before this work and remain uncommitted; this change does not touch or commit them.
- No push, merge, publishing, paid service or subagent was used.
