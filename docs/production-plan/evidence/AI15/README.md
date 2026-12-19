# AI15 Evidence — Kod do projektu (code to project)

- **Card:** AI15 · M9-02 · P1 · Później
- **Base SHA:** `ce0ff89` (AI12 committed on top of `92159c2`)
- **Scope implemented:** `importCodePage` in `@layouthero/platform` reuses the existing static `parseHtml`/`parseCss`/`styleForElement`/`parseCssColor`/`collectText` helpers from `websiteAdapter.ts`. It accepts local HTML/CSS text, converts supported DOM elements into editable LayoutHero layers (frames whose CSS `display`/`flex-direction`/`gap`/`padding`/`grid-template-columns` map to editable `Layout`, and text tags into editable `text` layers with `TextBody`), validates the resulting document with `validateStrict`, and returns a `source_map` from unique DOM paths (`html:1>body.page:1>main.hero:1>h1.hero-title:1` style) to stable node IDs. The importer never executes scripts, never evaluates markup and never fetches external assets. Missing/unsupported pieces are listed in `report.missing` with DOM path, tag and message.
- **Files:**
  - `packages/platform/src/codeToProject.ts`
  - `packages/platform/src/websiteAdapter.ts` (exported existing `classesOf`, `styleForElement`, `collectText`; no behavior change)
  - `packages/platform/src/index.ts`
  - `packages/platform/src/ai15.test.ts`

## Test inputs (synthetic local page, no network)

- Page `index.html` (`viewport_width: 1024`, `document_id: "doc-ai15"`, `project_id: "proj-ai15"`):
  - `body.page` with `padding: 24px`, `background: #f4f6fb`, `color: #0f172a`, `font-size: 16px`;
  - `main.hero[data-component="hero-card"][aria-label="Hero card"]` with `display: flex; flex-direction: column; gap: 16px; padding: 24px; background-color: #ffffff`;
  - `h1.hero-title#headline` `"Przedmioty, które zmieniają przestrzeń"` (`font-size: 32px`);
  - `p.hero-copy#copy` `"Opis lokalnej strony testowej."` (`font-size: 16px`);
  - `button.cta#cta[aria-label="Kup teraz"]` `"Kup teraz"`.

## Odbiór — expected vs actual

**Expected:** change text and spacing without rasterizing the whole page; keep the source map.

**Actual (`AI15 — edits text and spacing on editable layers without rasterization and keeps the source map stable`):**
- Import result: `schema: "layouthero.code-to-project.v1"`, `report.validation: "ok"`, `scripts_executed: 0`, `network_requests: 0`, `raster_layers: 0`, `supported: { frames: 2, text_layers: 3, total_nodes: 5 }`, `missing: []`.
- Source map: 5 entries with 5 unique DOM paths and 5 unique node IDs; root `code-root` maps `html:1>body.page:1`; headline entry maps `html:1>body.page:1>main.hero:1>h1.hero-title:1` with `source: { page: "index.html", tag: "h1", id: "headline", classes: ["hero-title"] }`; button entry has `aria_label: "Kup teraz"`.
- Hero frame layout equals `{ kind: "column", gap: 16, padding: { top: 24, right: 24, bottom: 24, left: 24 }, align: "start" }`; hero children IDs are the three text layer IDs; headline text `"Przedmioty, które zmieniają przestrzeń"`, `font_size: 32`, `font_id: "inter-regular-4.0"`; button text layer has `semantic_role: "button"` and text `"Kup teraz"`.
- Editable-only layers: all 5 nodes are `frame` or `text`; 0 `image` nodes; all `asset_ref: null`.
- Report trees: `report.dom` root tag `body`, path `html:1>body.page:1`, node `code-root`, child `main` (`node_id` = hero frame ID) with children `h1`, `p`, `button` mapped to the three text layer IDs; `report.document_tree` root `code-root` kind `frame` layout `column` gap `0` padding `24` → hero frame gap `16` padding `24` → three text nodes with the expected text.
- Validated edits through `DocumentStore.applyBatch`:
  - `UpdateNode` headline `text.characters = "Nowy nagłówek po edycji"` at revision 1 → revision 2;
  - `UpdateNode` hero `layout = { kind: "column", gap: 24, padding: 32 all sides, align: "start" }` at revision 2 → revision 3;
  - after edits all source-map DOM paths still resolve to the same stable node IDs (kinds unchanged, `asset_ref: null`), headline text is updated, hero layout gap is `24`, and no image node exists;
  - `store.undo({ expected_revision: 3 })` restores hero gap `16`/padding `24` while keeping the edited headline; `store.redo({ expected_revision: 4 })` restores gap `24`/padding `32`.

## Próba negatywna — expected vs actual

**Expected:** a foreign script is not executed by the importer; missing pieces are visible in the report.

**Actual (`AI15 — never executes foreign scripts and reports missing pieces explicitly`):**
- Input `niezaufana.html` contains `<script>globalThis.__layoutheroScriptExecuted = true; document.body.innerHTML = "mutated";</script>`, `<iframe src="https://example.test/embed">`, `<img src="https://example.test/photo.png">`, `<marquee>Skrolowany tekst</marquee>`, `<template><p>Ukryty szablon</p></template>`; CSS `.hero { display:flex; gap:12px; animation: fade 1s; box-shadow: 0 0 4px #000; }`.
- `globalThis.__layoutheroScriptExecuted` is `undefined`; `scripts_executed: 0`; `network_requests: 0`; `raster_layers: 0`.
- `report.missing` codes include `SCRIPT_NOT_EXECUTED`, `IFRAME_UNSUPPORTED`, `IMAGE_NOT_IMPORTED`, `EXTERNAL_ASSET_UNSUPPORTED`, `UNSUPPORTED_TAG`, `SHADOW_DOM_UNSUPPORTED`, `CSS_PROPERTY_UNSUPPORTED`.
- Script entry: `dom_path` under `script:` (`html:1>body:1>main.hero:1>script:2`), `tag: "script"`, message `"Scripts are not executed by the importer; script content is ignored."`.
- `IFRAME_UNSUPPORTED` path contains `iframe:`; `IMAGE_NOT_IMPORTED` path contains `img:`; `UNSUPPORTED_TAG` tag `marquee`; `SHADOW_DOM_UNSUPPORTED` tag `template`.
- `CSS_PROPERTY_UNSUPPORTED` messages include `animation` and `box-shadow`; `missing_summary`: `SCRIPT_NOT_EXECUTED: 1`, `CSS_PROPERTY_UNSUPPORTED: 2`.
- Imported text layers contain `"Bezpieczny import"` and do not contain `__layoutheroScriptExecuted`, `mutated`, `Ukryty szablon` or `Skrolowany tekst`.

## Commands run and real output

```
$ pnpm --filter @layouthero/platform lint
> tsc --noEmit
(exit 0)

$ pnpm --filter @layouthero/platform test -- src/ai15.test.ts
 ✓ src/ai15.test.ts (2 tests) 40ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

## Limitations and open gates

- The importer takes local HTML/CSS text supplied by the caller; loading/authorizing a file from disk or a URL and UI for choosing an allowed local example are not implemented here (OPEN). No network requests exist in this module.
- CSS support is a deterministic static subset (flex column/row, grid column count, gap, padding, colors, font sizes); the full cascade, computed layout, media queries per breakpoint, images/backgrounds, inline styles, tables, forms and animations are not imported and are reported only where detected (OPEN).
- Images/assets are not embedded; rasterization is intentionally absent. Visual parity between the source page in a real browser and the editable LayoutHero layers is not measured here (OPEN).
- The detached static DOM parser is not a browser DOM; live DOM/style extraction and private adapters remain outside this card (OPEN).
