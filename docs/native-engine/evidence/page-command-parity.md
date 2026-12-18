# Native page command parity evidence

Date: 2026-12-18

## Scope

The native command store supports `CreatePage`, `RenamePage`, and `CreateNode.page_id` for root nodes. Omitted `page_id` keeps the existing first-page default. Page names are trimmed and limited to 80 UTF-16 code units, matching the TypeScript command store. Changes use the existing atomic batch, revision, preview, permission, and undo/redo paths.

The CLI batch format remains the existing serde externally tagged format, for example `{"CreatePage":{"id":"page-2","name":"Landing"}}`. Proposal generation explicitly rejects page operations and targeted `CreateNode.page_id`; this does not widen AI operation support.

## Verification

- `CARGO_BUILD_JOBS=1 cargo fmt --all -- --check` — passed.
- `CARGO_BUILD_JOBS=1 cargo check --locked --workspace` — passed; existing warnings remain in `gpu` and `bench`.
- `CARGO_BUILD_JOBS=1 cargo clippy --locked --workspace --all-targets` — passed; existing Clippy warnings remain across the workspace.
- `CARGO_BUILD_JOBS=1 cargo test --locked --workspace --all-targets` — passed, including the new real CLI two-page batch test.
- `CARGO_BUILD_JOBS=1 cargo build --locked --workspace --release` — passed; existing warnings remain in `gpu` and `bench`.
- `pnpm run typecheck` — passed.
- `pnpm --filter @layouthero/core test -- src/commands.test.ts` — passed (26 tests).
- `pnpm --filter @layouthero/proposal test -- src/proposal.test.ts` — passed (15 tests).
- `pnpm --filter @layouthero/proposal lint` — passed.
- `git diff --check` — passed.

The CLI test runs `lh-cli` against a temporary document: it previews without saving, applies a batch that creates and renames pages and adds a root node to the second page, then checks the saved page order, roots, and revision.

## Limits

No shared operation-batch fixture was added. Rust uses serde externally tagged enum objects, while TypeScript operations use a `kind` discriminator and different field conventions. A shared fixture needs an explicit wire-format contract and translation layer, which is outside this parity change. Existing document fixtures continue to test the cross-language document format.

This evidence does not close M1-12. Its K11 gate remains open.
