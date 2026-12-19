# AI06 Evidence — Walidacja operacji (operation validation)

- **Card:** AI06 · M3-05 · P0 · Alfa
- **Base SHA:** `65236f3`
- **Scope implemented:** `validateOperationBatch` restricts model output to a versioned command list (`schema_version: "1"`, 21 typed operation kinds from `@layouthero/core`) with required field/type checks and limits (`max_commands`, `max_string_length`, `max_coordinate`, `max_collection_items`, `max_depth`). Validation is all-or-nothing: one invalid command (foreign document, unknown kind, missing field, bad type, limit breach, script text) rejects the whole batch and returns no operations. Errors carry the command `index`, `code`, `reason` and path. Command text is never evaluated or executed; forbidden prototype keys are rejected.
- **Files:**
  - `packages/proposal/src/operation-validation.ts`
  - `packages/proposal/src/index.ts`
  - `packages/proposal/src/ai06.test.ts`

## Test inputs (synthetic, no network)

- Valid command shape: `{ kind: "UpdateNode", id: { value: "n-1" }, patch: { name: "title-N" } }`.
- Envelope: `{ schema_version: "1", document_id: "doc-1", commands: [{ id, document_id?, command }] }` (flat operation form with `document_id` also supported).

## Odbiór — expected vs actual

**Expected:** from a batch of 10 commands, the last points to a foreign document → reject all.

**Actual (`AI06 — acceptance: last of 10 commands points to a foreign document`):**
- 9 valid commands + command 10 with `document_id: "doc-foreign"` and `expected_document_id: "doc-1"`:
  - `ok: false`, `error.code: OPERATION_BATCH_REJECTED`, `rejected_all: true`, `accepted_count: 0`, no `operations` field returned.
  - Exactly 1 issue: `{ index: 9, code: "FOREIGN_DOCUMENT", command_id: "cmd-10" }`; reason mentions `doc-foreign` and `doc-1`.
- Flat list with last command carrying `document_id: "doc-other"`: rejected with `index: 9`, `FOREIGN_DOCUMENT`.
- Valid 2-command batch: `ok: true`, `schema_version: "1"`, `document_id: "doc-1"`, `command_ids: ["cmd-a", null]`, operations equal normalized commands with envelope `document_id` stripped.

## Próba negatywna — expected vs actual (negative set)

**Expected:** show index and reason; never execute text as code.

| Case | Issue observed | Check |
|---|---|---|
| Raw script string command `process.exit(1); globalThis.__ai06Pwned = true;` | `index: 0`, `INVALID_COMMAND_TYPE` ("never executed as code") | `__ai06Pwned` stays undefined |
| Script text in wrapper `{ command: "(() => …)()" }` | `index: 0`, `INVALID_COMMAND_TYPE`, `command_id: "bad-cmd"` | not executed |
| Script-like literal in `patch.name` | batch accepted, value stored literally | not evaluated |
| Unknown kind `RunShell` | `index: 0`, `UNKNOWN_COMMAND`, reason mentions `RunShell` | rejected |
| Missing `patch` for `UpdateNode` | `index: 0`, `MISSING_FIELD`, path `command.patch` | rejected |
| `id: "n-1"` (string, not id object) | `index: 0`, `INVALID_FIELD_TYPE`, path `command.id` | rejected |
| 501-char name | `index: 0`, `STRING_TOO_LONG`, path `command.patch.name` | rejected |
| geometry `x: 2_000_000` | `index: 0`, `COORDINATE_OUT_OF_RANGE`, path `command.patch.geometry.x` | rejected |
| array length 3 with `max_collection_items: 2` | `COLLECTION_TOO_LARGE` | rejected |
| nested depth 6 with `max_depth: 3` | `DEPTH_EXCEEDED` | rejected |
| `schema_version: "2"` | `index: null`, `UNSUPPORTED_SCHEMA_VERSION` | rejected |
| 3 commands with `max_commands: 2` | `TOO_MANY_COMMANDS` | rejected |
| empty `commands: []` | `index: null`, `EMPTY_COMMANDS` | rejected |
| batch `document_id: "doc-9"` vs expected `"doc-1"` | `index: null`, `FOREIGN_DOCUMENT` | rejected |
| `__proto__` key in command patch (JSON input) | `UNSUPPORTED_KEY` | rejected, `({}).polluted` undefined |

## Commands run and real output

```
$ pnpm --filter @layouthero/proposal lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/proposal test -- src/ai06.test.ts
 ✓ src/ai06.test.ts (8 tests)
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

`packages/proposal/src/ai06.test.ts`: 8 tests passed.

Note: the full `@layouthero/proposal` suite at this base has 1 pre-existing failure (`c3-03.test.ts` requires `target/wasm32-unknown-unknown/release/lh_adapter.wasm`, which is not built in this worktree). The new `ai06.test.ts` was run in isolation and passes.

## Limitations and open gates

- Field/type validation is structural (required fields, id shapes, primitive types, limits); semantic document validation still happens in `DocumentStore.applyBatch`/`ProposalEngine` when operations are applied.
- Unknown extra fields on operations are passed through to core validation; no schema-closing whitelist per operation kind yet.
- Integration with an actual model output pipeline and UI review display of errors is not wired; OPEN.
