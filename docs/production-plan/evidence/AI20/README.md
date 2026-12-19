# AI20 Evidence — Usuwanie pamięci projektu (project AI memory deletion)

- **Card:** AI20 · M6-11 · P1 · Beta · **Wymaga:** AI09
- **Base SHA:** `635a911` (AI19 committed)
- **Scope implemented:** `ProjectAiMemory`, `createProjectAiMemory` and `clearProjectAiMemory` in `@layouthero/task-composer`, separating:
  - `document_data` — document registrations only (project, document ID, revision, snapshot SHA-256, counts); documents are never stored, mutated or cleared by AI memory clearing;
  - `local_summaries` — local AI summaries/notes per project;
  - `vectors` — local vector embeddings per project;
  - `send_registry` — local metadata of provider sends (provider, destination, purpose, payload SHA-256, token count, timestamps);
  - `decision_memory` — optional AI09 approved decisions scoped to the project/documents, cleared through `DecisionMemory.clearProject`.
  `buildRequestNotes(projectId, ...)` builds the notes for the next request from remaining summaries, vectors, send registry and decisions. `clearProject(projectId, { now })` returns a category report with before/after counts, removed IDs, preserved document data, untouched other-project counts and a `remote_deletion` limitations report for already-sent data. Send registry entries are removed locally only; no remote deletion is requested or claimed.
- **Files:**
  - `packages/task-composer/src/project-memory.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai20.test.ts`
  - `docs/production-plan/evidence/AI20/category-report.json`, `negative-sent-data.json` (actual report JSON from the test's `AI20_ARTIFACT` output lines, formatted without changing values)

## Test inputs

- Project A (`proj-a`, document `doc-a` revision 1): two local summaries `sum-a1`, `sum-a2`; vector `vec-a` (`[0.25,0.5,0.75]`, chunk text `A vector chunk about hero layout.`); one provider send `send-a` (`provider-alpha`, `provider-alpha://text`, payload SHA-256 `8253e3816b3409011f373e620dc92f1d3d1a68d9f79457484c672358d1a09d3c`); approved decision `dec-a` (`Decision A: hero uses teal.`); document registration snapshot SHA-256 `db88b7f825eb6552200d7115d1304208944d4572aa870f9173621444b7a0fe24` (1 page, 1 node, 0 tokens, 0 components).
- Project B (`proj-b`, document `doc-b` revision 1): one local summary `sum-b1` (`B note: preserve brand spacing.`), vector `vec-b` (`B vector chunk about brand layout.`), approved decision `dec-b` (`Decision B: brand spacing stays 24 px.`), document registration; no sends.
- Project C (negative test, `proj-c`, document `doc-c` revision 1): two provider sends `send-c1` (`provider-one://chat`, payload SHA-256 `0423de23fdca4536e45b77d1b7a0f3aac55711cb89877d7f9138b6ae617268ba`) and `send-c2` (`provider-two://completion`, payload SHA-256 `6c1b977a99f21922f8dbbaecad55f494dc02411b1b08c28e667b519e651f9181`), one local summary `sum-c1`, document registration snapshot SHA-256 `af41c6a1666a72f3beaad9d219f6ba8e6ff3b901eaa9917796b454db44ae99f2`.
- Synthetic documents are minimal valid in-memory documents for the test; no network; no secrets; digests are real SHA-256 values computed in the test.

## Odbiór — expected vs actual

**Expected:** clear AI memory in A; the next request contains no previous notes; B is unchanged.

**Actual (`AI20 — clears AI memory in A, removes previous notes from the next request and leaves B unchanged`):**
- Before clear, next-request notes for A: counts `{ local_summaries: 2, vectors: 1, send_registry: 1, decision_memory: 1 }`, note record IDs `["sum-a1","sum-a2","vec-a","send-a","dec-a"]`, including text `A previous note: keep hero simple.`.
- `clearProjectAiMemory(memory, "proj-a", { now: "2026-12-19T12:00:10.000Z" })` report (`category-report.json`):
  - `document_data`: before `1`, after `1`, removed `0`, `cleared: false`, `preserved: true`, scope `document_data`; registrations preserved with snapshot SHA-256 `db88b7f8...a0fe24`.
  - `local_summaries`: before `2`, after `0`, removed `2`, IDs `["sum-a1","sum-a2"]`, `cleared: true`.
  - `vectors`: before `1`, after `0`, removed `1`, IDs `["vec-a"]`.
  - `send_registry`: before `1`, after `0`, removed `1`, IDs `["send-a"]`.
  - `decision_memory`: available `true`, before `1`, after `0`, removed `1`, IDs `["dec-a"]`.
  - `other_projects_after_clear`: `[{ project_id: "proj-b", local_summaries: 1, vectors: 1, send_registry: 0, document_data_registrations: 1, decision_memory_accepted: 1 }]`.
- After clear, next-request notes for A: `notes: []`, counts `{ local_summaries: 0, vectors: 0, send_registry: 0, decision_memory: 0 }`; `memory.snapshotCounts("proj-a")` = `{ document_data: 1, local_summaries: 0, vectors: 0, send_registry: 0 }`.
- B unchanged: `buildRequestNotes("proj-b", ...)` after clear deep-equals before (summary, vector, decision notes; counts `{1,1,0,1}`); `snapshotCounts("proj-b")` = `{ document_data: 1, local_summaries: 1, vectors: 1, send_registry: 0 }`; accepted decisions are `["dec-b"]`; B decision suggestion still cites `dec-b`; A decision suggestion cites none.
- Documents unchanged: `canonicalJson(docA)` and `canonicalJson(docB)` equal their pre-clear snapshots.
- A send registry entry removed locally while the report states provider-side copies remain (`provider_copy_status: "not_deleted"`, limitations below).

## Próba negatywna — expected vs actual

**Expected:** for data already sent to a provider, give real deletion limitations.

**Actual (`AI20 — reports real deletion limitations for data already sent to a provider`, report in `negative-sent-data.json`):**
- Local categories: `local_summaries` `1 → 0` (removed `sum-c1`); `send_registry` `2 → 0` (removed `send-c1`, `send-c2`); `document_data` `1 → 1`, `preserved: true`.
- `remote_deletion`:
  - `remote_deletions_performed: 0`
  - `provider_side_deletion_possible: false`
  - `provider_side_deletion_verified: false`
  - `provider_copy_status: "not_deleted"`
  - `exposures_before_clear`: two entries (`send-c1`, `send-c2`) with provider, destination, `sent_at`, real payload SHA-256 values captured before local removal and `provider_copy_status: "not_deleted"`.
  - `statement`: `Removed 2 local send registry entries; 2 provider-side copy record(s) remain and cannot be deleted or verified locally.`
  - `limitations` (actual statements):
    1. `PROVIDER_COPIES_NOT_ACCESSIBLE` — “Provider-side copies, request logs, caches and backups of already sent data are outside this local memory and cannot be deleted by clearing local AI memory.”
    2. `NO_REMOTE_DELETION_REQUEST_SENT` — “This operation removes only local summaries, vectors, send registry entries and decisions; it does not send a deletion request to any provider.”
    3. `REMOTE_DELETION_NOT_VERIFIABLE_LOCALLY` — “Verification of remote deletion is not possible from local storage; any provider deletion must be requested and confirmed through the provider's own process and retention policy.”
- After clear, `buildRequestNotes("proj-c").notes` is `[]`; `snapshotCounts("proj-c")` = `{ document_data: 1, local_summaries: 0, vectors: 0, send_registry: 0 }`.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0)

$ AI20_REPORT_DIR=/tmp/ai20 pnpm --filter @layouthero/task-composer test -- src/ai20.test.ts
 ✓ src/ai20.test.ts (2 tests)
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

## Limitations and open gates

- Provider-side deletion is not implemented: no deletion API/request is sent, and deletion/completion cannot be verified locally. Real provider deletion requires provider integration and confirmation, which stays OPEN (negative test reports this limitation instead of claiming deletion).
- `ProjectAiMemory` is an in-memory model/API; persistent storage of summaries/vectors/send registry on disk or in a database and UI confirmation for clearing are OPEN.
- Vector embeddings are stored as supplied numbers; no embedding model or external provider is invoked.
- The test uses synthetic local documents and provider identifiers (`provider-alpha/one/two`); no real provider, user, network or measurement is claimed. Maintainer sign-off for M6-11 remains OPEN.
