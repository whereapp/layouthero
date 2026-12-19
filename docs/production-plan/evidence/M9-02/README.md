# M9-02 — Website adaptation and implementation verification

## Status
**Automated static-fixture tests passed; no real customer website, private adapter or live hosting verification.** No generic website adaptation promise is made.

## Acceptance (BACKLOG.md: M9-02)
"Authorized synthetic site fixture; DOM/style extraction and visual comparison; private adapters separate." Dependencies: M9-01, M6-11.

## Implementation
- `packages/platform/src/websiteAdapter.ts` — deterministic static HTML parser, simple CSS parser with `@media` and `:root` custom properties, `extractSite`, `buildAdaptedDocument`, `compareRgba` pixel diff; V4 M9-02.01 additions: `authorizeSiteUrl` (origin must be in the explicit consent allow-list; lookalike/external/invalid/scheme errors rejected) and `compareSiteSpacing` (spacing property changes with page, element path, component, viewport width, element width, before/after and `deltaPx`).
- Authorized synthetic fixture: `packages/platform/fixtures/authorized-site/{index.html,about.html,styles.css}` (synthetic, no customer data).
- Spec: `docs/production-plan/M9-02-website-adaptation.md`.
- Tests: `packages/platform/src/c7-03.test.ts` (7 tests), `packages/platform/src/m9.test.ts` (M9-02.01). Evidence: `v4-evidence.json`, `docs/competitive/evidence/C7-03/adaptation-report.json`.

## Automated results (Linux x64, node v22.23.5)
- Authorization: `https://authorized.example/index.html` accepted; `https://customer.example/page` and lookalike `https://authorized.example.evil.test/page` rejected with `OUTSIDE_CONSENT`; invalid URL rejected `INVALID_URL`; `ftp://` rejected with `UNSUPPORTED_SCHEME`.
- Spacing diff on the synthetic fixture: changing `.card` padding from `16px` to `24px` produced 2 changes (one per fixture page), each reporting element path `>html>body>section.card`, component `card`, viewport width `640`, element width `260`, `before: "16px"`, `after: "24px"`, `deltaPx: 8`.
- Earlier C7-03 cases still cover deterministic extraction (2 pages, 19 elements, 6 components, tokens, media query 560→320), unsupported diagnostics, valid adapted document, clean HTML export and Chromium vs WASM visual diff 0.3021% within 0.5% tolerance.

## Pending / not claimed
- Static extraction does not execute JavaScript, does not implement a full CSS cascade, does not fetch external assets and reports Shadow DOM/iframes/fonts as diagnostics. No customer sites, private adapters or hosted implementation were inspected.
- The spacing diff compares two extractions; the live-browser screenshot comparison in C7-03 covers the unchanged synthetic fixture only.
- Any future customer adapter must be separate, signed/sandboxed and explicitly authorized; maintainer C6-08/release gates remain open.

## Reproduce
```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
