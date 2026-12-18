# LayoutHero — Website adaptation and implementation verification (M9-02)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M9-02)
"Authorized synthetic site fixture; DOM/style extraction and visual comparison; private adapters separate." Dependencies: M9-01 (done), M6-11 (done).

## Source of truth
No dedicated V3 screen views for M9-02. Builds on M4-02 (HTML/CSS/React exporters), M4-06 (delivery gate), M6-06 (component mapping/Git handoff), M6-11 (AI benchmark), PRODUCT.md (non-goals: not a Figma clone, no arbitrary customer website adaptation without authorization).

## 1. Authorized synthetic site fixture
- Synthetic site fixture is a controlled, authorized test site (not a real customer site) with known DOM structure, styles, and layout.
- Fixture includes: multiple pages, responsive breakpoints, design tokens, component library, custom fonts, images, and interactive elements.
- Fixture is versioned and stored in repo as test data; no production customer data.
- Used only for validation of extraction/adaptation pipeline; not shipped in alpha.

## 2. DOM/style extraction
- Extraction pipeline: load page → wait for network idle → extract DOM tree → extract computed styles → extract design tokens (colors, typography, spacing) → extract component hierarchy.
- Extraction runs in headless browser (Playwright/Chromium) with deterministic viewport and device scale.
- Output: structured JSON with DOM tree, styles, tokens, components; schema validated.
- Unsupported features (custom JS frameworks, Web Components, Shadow DOM) flagged as diagnostics, not silently dropped.

## 3. Visual comparison
- Render extracted layout in LayoutHero renderer (M1-04 headless) at same viewport.
- Compare reference screenshot (from browser) vs LayoutHero render using pixel-diff with declared tolerances (QUALITY.md:5 golden fixtures with tolerances).
- Visual diff report: pixel difference %, layout shift, missing tokens, unsupported features.
- Comparison is deterministic; same fixture + same renderer version = same result.

## 4. Private adapters separate
- Customer-specific website adapters (for proprietary sites, authentication flows, custom JS frameworks) are separate from core extraction pipeline.
- Core pipeline is generic and open-source (AGPL-3.0-only); private adapters are proprietary extensions not distributed with core.
- Private adapters follow Extension SDK (M9-01) pattern: signed, sandboxed, permission-scoped.
- No private adapter code or customer data in repo (PRODUCT.md:24).

## 5. View/task relationship
No dedicated V3 screen views; builds on M4-02, M4-06, M6-06, M6-11, PRODUCT.md.

## 6. Dependencies satisfied
- M9-01 (Extension SDK): done — sandboxed extension, API versioning, permissions, distribution
- M6-11 (AI design intelligence and benchmark): done — high-level tasks, blind evaluation baseline, reproducible results

## 7. Known limitations
- Website adaptation is a specification artifact; no extraction pipeline implemented in alpha (pre-alpha per AGENTS.md)
- No claim of arbitrary customer website adaptation without authorization (PRODUCT.md:22 non-goal)
- Synthetic fixture only; no real customer site adaptation in alpha
- Visual comparison tolerance thresholds require maintainer calibration before use

## 8. Signoff
- Authorized synthetic site fixture specified: yes (section 1)
- DOM/style extraction specified: yes (section 2)
- Visual comparison specified: yes (section 3)
- Private adapters separate: yes (section 4)

Maintainer review required before M9-02 signoff (HANDOFF.md). Link one focused PR with task ID M9-02.

## Next (M9+)
- M9 complete after M9-02 signoff
- Program complete (M5-M9 all tasks prepared)
