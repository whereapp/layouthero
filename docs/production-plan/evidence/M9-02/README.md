# M9-02 — Website adaptation and implementation verification

## Status
Prepared. Awaiting maintainer review. No tag/release implied.

## Acceptance (BACKLOG.md: M9-02)
"Authorized synthetic site fixture; DOM/style extraction and visual comparison; private adapters separate." Dependencies: M9-01 (done), M6-11 (done).

## Deliverable
- `docs/production-plan/M9-02-website-adaptation.md` — website adaptation spec with:
  - Authorized synthetic site fixture: controlled test site with known DOM/styles/layout/tokens/components; versioned, no customer data
  - DOM/style extraction: headless browser pipeline, DOM tree + computed styles + tokens + component hierarchy; unsupported flagged as diagnostics
  - Visual comparison: LayoutHero renderer vs browser screenshot, pixel-diff with tolerances (QUALITY.md:5), deterministic
  - Private adapters separate: customer-specific adapters proprietary, Extension SDK pattern, no customer data in repo
  - Dependencies satisfied (M9-01, M6-11), known limitations, signoff

## Source of truth
M4-02, M4-06, M6-06, M6-11, PRODUCT.md. No dedicated V3 screen views.

## Validation
- Reviewed against SCREENS.md, PRODUCT.md, QUALITY.md, M9-01, M6-11, BACKLOG.md, MASTER-DESIGN.md
- No code changes; no build/test impact
- No secrets, credentials, or real endpoints

## Gate
Maintainer review required before M9-02 signoff (HANDOFF.md). Link one focused PR with task ID M9-02.

## Next (M9+)
- M9 complete after M9-02 signoff
- Program complete (M5-M9 all tasks prepared)
