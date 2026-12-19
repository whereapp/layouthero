# Native CLI page selection evidence

Date: 2026-12-18

## Scope

`lh-cli render` now accepts an explicit page ID:

```sh
lh-cli [--root DIR] [--json] [--overwrite] render <path> \
  --width N --height M [--page ID] [--png FILE] [--rgba FILE] [--scene FILE]
```

`--page-id ID` is accepted as an alias; both flags together or repeated flags are rejected as `INVALID_INPUT`.

Without `--page`, render keeps the existing raw-wire `ProjectionSession::open_wire` path and the existing JSON/human output shape. JSON output has no `page` field and the scene includes roots from every page, matching previous callers.

With `--page`, the whole document is parsed and strictly validated through `lh_core::parse_and_validate_json`. The page ID is looked up exactly. The CLI then derives a nonmutating view by cloning the validated document and replacing only `manifest.pages` with the selected page. `tokens`, `components`, node `asset_ref` values, and all other document data stay unchanged. The derived document goes through the existing `ProjectionSession::open(&view, width, height)` projection path. JSON output adds `"page": "<ID>"`; human output adds `page=<ID>`.

Selection errors:

- Invalid page ID syntax (empty or more than 128 bytes) -> `INVALID_INPUT`.
- Valid but absent page ID -> `NOT_FOUND`.
- Canonical document validation failures -> `INVALID_INPUT`, except size/depth limits -> `LIMIT_EXCEEDED`.

Selection and validation happen before output preflight, staging, or publishing. A rejected request leaves existing outputs unchanged and creates no new outputs or `.lh-output-*` staging files. The input document is not modified. Existing `--root` path isolation applies to the input and all outputs.

## Tests and fixture

The shared fixture [two-pages-overlap.json](../../../benchmarks/native/cli/fixtures/two-pages-overlap.json) has two pages with the same `64x48` root geometry and distinct solid colors, each with an `asset_ref` child. It also carries a token definition and a component definition.

Rust real-binary tests in [render.rs](../../../benchmarks/native/cli/tests/render.rs):

- `render_page_selection_distinguishes_overlapping_pages_by_scene_and_pixels`: selects `page-1` and `page-2`; checks the selected root and asset appear in scene nodes, the other page does not, center RGBA pixels match the selected page color, token/component/asset diagnostics are preserved, and the input bytes stay unchanged.
- `render_without_page_keeps_all_pages_and_legacy_json_shape`: default render includes roots from both pages and omits the `page` field from JSON.
- `render_rejects_missing_and_invalid_page_without_touching_outputs`: checks `NOT_FOUND` for a missing page, `INVALID_INPUT` for empty/oversized page IDs, missing flag values, and duplicate `--page` arguments; existing outputs are unchanged, new outputs are not created, and no staging files remain.
- `render_page_selection_validates_whole_canonical_document`: corrupts the unselected page and verifies selecting the valid page is still rejected without output.

Path isolation test in [path_security.rs](../../../benchmarks/native/cli/tests/path_security.rs):

- `render_page_selection_preserves_root_isolation`: valid `--page` with an escaping `--png` path is rejected and no file is written outside the root.

Cross-engine parity test in [headless-render.test.ts](../../../apps/web/src/test/headless-render.test.ts):

- `selects the same single page in native CLI --page and the web projection view`: builds the same single-page derived view as `CanvasViewport`, projects it with WASM `projectShapes`, runs native `lh-cli render --page` for each page, and checks byte-identical PNGs, equal scene nodes, and different PNGs for the two overlapping pages.

## Local verification

All commands ran from the layouthero repository root on `fix/recovery-ci` after `71e5e42`:

- `CARGO_BUILD_JOBS=1 cargo fmt --all -- --check` — passed.
- `CARGO_BUILD_JOBS=1 cargo clippy --locked --workspace --all-targets` — passed; existing workspace warnings remain.
- `CARGO_BUILD_JOBS=1 cargo test --locked --workspace --all-targets` — passed.
- `CARGO_BUILD_JOBS=1 cargo build --locked --workspace --release` — passed; existing warnings remain in `lh-gpu` and `lh-bench`.
- `CARGO_BUILD_JOBS=1 cargo build --locked --release --target wasm32-unknown-unknown -p lh-adapter` — passed.
- `node apps/web/scripts/copy-wasm.mjs` — copied the release WASM into the gitignored `apps/web/dist`.
- `pnpm --filter web exec vitest run --config vitest.headless.mts` — passed, 2 tests (recovery export parity and page-selection parity).
- `pnpm run typecheck` — passed.

Manual smoke command on the fixture:

```sh
tmp=$(mktemp -d)
cp benchmarks/native/cli/fixtures/two-pages-overlap.json "$tmp/doc.json"
./target/release/lh-cli --root "$tmp" --json render "$tmp/doc.json" \
  --width 64 --height 48 --page page-1 --png "$tmp/page-1.png" --rgba "$tmp/page-1.rgba"
./target/release/lh-cli --root "$tmp" render "$tmp/doc.json" \
  --width 64 --height 48 --page page-2 --scene "$tmp/page-2.scene.json"
rm -rf "$tmp"
```

JSON output contained `"page":"page-1"`; human output was:

```text
rendered /tmp/.../doc.json 64x48 revision=7 page=page-2 scene=/tmp/.../page-2.scene.json
```

## Limits

- This changes only the CLI selection boundary. The rectangle projection profile still diagnoses tokens and components instead of instantiating or resolving them.
- Native Rust command-store page operations are still covered by [page-command-parity.md](page-command-parity.md); this change does not add new command operations.
- This evidence does not close M1-12. The K11/CI gate remains open.
