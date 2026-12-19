# C4-02 — Semantic export on the 3 starter kits

Status: automated gate passed (syntax/parse validation, not a full app runtime build).

- HTML/CSS export: semantic tags (`h2`, `p`, `button`, `a`, `main`, `header`, `footer`), escaped text, responsive CSS (`@media (max-width: 768px)`), viewport meta, asset provenance list, unsupported layout/asset warnings.
- React export: valid component identifiers, `React.createElement` output (no JSX), text as JSON string, provenance list.
- Test: `apps/web/src/export/c4-02.test.ts` — exports all 3 starter kits; every generated TSX passes `node --check`; report `report.json`; files in `kit-saas/`, `kit-commerce/`, `kit-mobile/`.
- `packages/export`: 8/8 existing tests pass; lint passes.
- Limitation: no “blanket pixel parity” claim; screenshot checks are in C4-05.
