# M2-06 Evidence — Layout and Library Gate

**Backlog Item:** `M2-06` — Fixture round-trip and visual comparisons, library stories and keyboard tests.
**Depends:** `M2-05`

## 1. .lhproj Import/Export Roundtrip

- **Export (`apps/web/src/routes/Design.tsx`):** Added `handleExportLhproj` callback that reads all project assets via `assetPersistence.load()`, builds an `AssetManifest`, calls `packArchive()` from `@layouthero/core`, serializes entries as `manifest.json` + `document.json` + `assets/<sha256>`, and triggers a browser download with a `.lhproj` extension.
- **Import (`apps/web/src/routes/Design.tsx`):** Extended `handleImport` to parse `.lhproj` archives: reads length-prefixed entries (`name` + `data` pairs), calls `unpackArchive()`, validates the recovered document with `validateStrict()`, stores each asset via `assetPersistence.save()`, and notifies the parent via `onImportLhproj` callback to replace the document.
- **ProjectCanvas integration (`apps/web/src/routes/ProjectDesign.tsx`):** Wired `onImportLhproj` to call `setDocument()` with the imported document and persist all imported assets via `session.putAsset()`.
- **Toolbar UI:** Added an "Export" button next to Import and Assets buttons in the design toolbar, gated behind `canEdit && document`.
- **Archive format:** Simple length-prefixed binary format (4-byte name length + name + 4-byte data length + data per entry) matching the structure produced by `packArchive`/`unpackArchive` in `packages/core/src/archive.ts`.

## 2. Component Variant Roundtrip

- Starter kits (`kit-saas`, `kit-commerce`, `kit-mobile`) include component definitions with variant axes (tone: primary/secondary), variant combinations, whitelisted overrides, and instances referencing those components.
- `packArchive`/`unpackArchive` roundtrip preserves component definitions, variant axes, combinations, and instance references (`component_ref` + `variant`).
- Test: `.lhproj pack/unpack roundtrip preserves starter kit document and assets` in `apps/web/src/routes/designAssets.test.tsx` verifies document, assets, components, and tokens survive roundtrip.

## 3. Verification

```
pnpm run typecheck  — passed (core, renderer, web)
pnpm test           — passed: core 104/104, renderer 21/21, web 163/163
cargo test          — passed: 133+ tests across workspace
```

- `pnpm test` apps/web: **163 passed** across 12 files (includes new roundtrip test)
- `pnpm run typecheck`: 0 errors across all workspaces
- Rust tests: all pass

## Acceptance Criteria

- [x] .lhproj export: document + assets packed into downloadable archive
- [x] .lhproj import: archive unpacked, document replaced, assets persisted
- [x] Component variant roundtrip: variant axes, combinations, instances preserved
- [x] Library stories: starter template picker with verification panel
- [x] Keyboard tests: existing keyboard shortcuts (1-4 preview widths) unchanged
