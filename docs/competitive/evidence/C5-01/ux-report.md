# C5-01 — UX, State Integrity, and Accessibility Audit Report

Date: 2026-12-19  
Scope: `apps/web` alpha routes, components, and V3.1 required state inventory  
Automated run: [a11y-smoke-report.json](a11y-smoke-report.json) (`ok: true`, 36 route-viewport cells, 0 console/page/network errors, 0 external requests)

---

## 1. Executive Summary

- All **65 original V3.1 base screens** and **17 supplemental production surfaces (72 states)** are mapped to real routes or marked explicitly as `static-shell`, `disabled-stub`, or `unsupported` in [route-state-matrix.json](route-state-matrix.json).
- Five real **simulated-success / broken-action / accessibility bugs** were found and fixed safely within `apps/web/src/components/**` and `apps/web/src/routes/**`, with unit tests and Playwright verification.
- The automated 4-width Playwright smoke (`320`, `390`, `768`, `1440`) passed **all 7 behavioral checks**, with **0 horizontal overflow**, **0 unlabeled controls**, **0 disabled buttons without accessible reasons (`disabledNoReasonCells: []`)**, **0 missing `<main>` / `<h1>` issues**, **0 missing `alt` attributes**, and **0 sampled Tab focus stops lacking visible focus indicators**.
- **Previously identified 768 px CSS defect (fixed in parent follow-up)**: `.lh-project-card` now stacks at `@media (max-width: 768px)` in `apps/web/src/index.css`, eliminating the collapsed `0×84 px` title and button overlap at `768 px`.
- **Two mandatory human gates remain pending** (cannot be completed by an agent): manual keyboard + assistive technology (screen reader) audit, and the 12-participant consenting usability trial.

---

## 2. Fixes Applied in C5-01

| File | Defect Found | Fix Applied | Verification |
|---|---|---|---|
| `apps/web/src/components/HelpDrawer.tsx` | **Simulated success**: clicking "Pokaż podpowiedzi startowe ponownie" only toggled dead local state and closed the drawer without clearing `localStorage` or restoring `OnboardingHints`. | Calls exported `resetOnboardingHints()` to remove `ONBOARDING_STORAGE_KEY` and dispatch `ONBOARDING_CHANGED_EVENT`, then closes the drawer. Removed unused `dismissed` state. | `HelpDrawer.test.tsx` + Playwright `onboardingRestore` (`passed: true`) |
| `apps/web/src/components/OnboardingHints.tsx` | **Redundant / confusing no-op**: "Przywróć podpowiedzi" button appeared inside the already-visible banner (unreachable when dismissed, no-op when visible), and component did not react to reset events. | Subscribes to `ONBOARDING_CHANGED_EVENT` and `storage` events; removed the redundant "Przywróć podpowiedzi" button from the visible banner. | `OnboardingHints.test.tsx` + Playwright `onboardingRestore` (`passed: true`) |
| `apps/web/src/routes/Projects.tsx` | **Duplicate broken UI**: opening rename rendered both a controlled modal `Drawer` (`rename-dialog-input`) and a duplicate inline `<form>` with an uncontrolled `<input data-testid="rename-input">` whose edits were ignored. | Removed the dead inline rename form; the single accessible modal `Drawer` owns project rename. | `Projects.test.tsx` + Playwright `projectsRename` (`duplicateInlineCount: 0`, persisted after reload) |
| `apps/web/src/routes/Review.tsx` | **Unclear mock AI & unexplained disabled controls**: `AiApprovalPanel` runs `model: "mock-local"` with a fixed green `SetStyle` operation without labeling it as mock-local; `SettingsConnections` disabled `Configure` and `Manage` without explanation. | Updated `AiApprovalPanel` heading/copy to state `tryb mock-local` and fixed green preview explicitly; added visible reason text wired via `aria-describedby` to `Configure` and `Manage`. | `reviewAi.test.tsx`, `App.test.tsx`, Playwright `settingsConnections` & `reviewMockLocalProposal` |
| `apps/web/src/components/AssetPanel.tsx` | **A11y / parity gap**: search `<input>` lacked an accessible name, Grid/List toggle buttons lacked `aria-pressed`, and list view lacked the `Remove` button present in grid view. | Added `aria-label="Search assets"`, `aria-pressed` on Grid/List buttons, and `Remove` button in list view. | `ImportWizard.test.tsx` |
| `apps/web/src/components/ImportWizard.tsx` | **A11y / narrow-width risk**: diagnostic banners lacked ARIA live roles; hardcoded `minWidth: 320` risked overflow inside a padded drawer at 320 px. | Added `role={d.kind === "error" ? "alert" : "status"}` on diagnostics and replaced `minWidth: 320` with `width: "100%", maxWidth: "100%"`. | `ImportWizard.test.tsx` + build |
| `apps/web/src/routes/Projects.tsx` (`NewProject`) | **LOW a11y**: disabled `"Utwórz projekt"` button on `/projects/new` lacked an accessible disabled reason (`aria-describedby` / `title`). | Added unique `useId()`-backed visible `<p className="lh-hint">` reason (`"Wpisz nazwę projektu, aby utworzyć projekt."` / `"Trwa tworzenie projektu…"`) wired via `aria-describedby` and `title`. | `Projects.test.tsx` + `audit.mjs` (`disabledNoReasonCells: []`) |
| `apps/web/src/routes/ProjectDesign.tsx` (`ProjectCanvas`) | **LOW a11y**: disabled `"Zapisz"` button lacked an accessible disabled reason when clean or saving. | Added unique `useId()`-backed `.lh-sr-only` reason (`"Brak niezapisanych zmian do zapisania."` / `"Trwa zapisywanie zmian."`) wired via `aria-describedby` and `title`. | `editor.test.tsx` + `audit.mjs` (`disabledNoReasonCells: []`) |
| `apps/web/src/canvas/CanvasViewport.tsx` | **LOW a11y**: disabled `"Fit selection"` button lacked an accessible disabled reason when no layer is selected. | Added unique `useId()`-backed `.lh-sr-only` reason (`"Select at least one layer to fit the selection."`) wired via `aria-describedby` and `title`. | `canvas.test.tsx` + `audit.mjs` (`disabledNoReasonCells: []`) |
| `apps/web/src/components/OnboardingHints.tsx` | **LOW copy mismatch**: theme hint on `/projects` said *"Przełącz jasny/ciemny motyw w nagłówku"* despite `<Header>` being hidden on `/projects`. | Updated copy to reference *"w nagłówku otwartego projektu lub w ustawieniach (`/settings/preferences`)"*. | `OnboardingHints.test.tsx` |

---

## 3. Automated 4-Width Smoke Results

Source: [a11y-smoke-report.json](a11y-smoke-report.json) (Chromium headless, offline external-request blocking enabled, built `apps/web/dist`).

Routes checked (9 × 4 widths = 36 cells):
`/projects` (plus empty-projects state checked before seeding), `/projects/new`, `/p/:id/plan`, `/p/:id/explore`, `/p/:id/design/overview`, `/p/:id/review`, `/p/:id/deliver`, `/settings/connections`, `/settings/preferences`.

| Metric | Result |
|---|---|
| Total route-viewport cells | 36 / 36 completed |
| Horizontal overflow (`scrollWidth > innerWidth`) | 0 / 36 |
| Unlabeled visible controls | 0 / 36 |
| Disabled buttons without accessible reason | 0 / 36 (`disabledNoReasonCells: []`) |
| Missing/duplicate `<main>` landmark | 0 / 36 |
| Missing/duplicate visible `<h1>` | 0 / 36 |
| Visible `<img>` missing `alt` | 0 / 36 |
| Sampled Tab stops without visible focus indicator | 0 / 36 |
| Console / page / failed URL / external blocked | 0 / 0 / 0 / 0 |
| Behavioral checks passed | 7 / 7 (`onboardingRestore`, `helpDrawerEscapeFocus`, `projectsRename`, `settingsConnections`, `settingsPreferences`, `reviewMockLocalProposal`, `mobileDesignDrawerEscape`) |

Visual spot-checks:
- [projects-768.png](screenshots/projects-768.png) — regenerated after parent 768 px CSS fix; stacked card layout, zero collapsed titles, zero overflow.
- [design-320.png](screenshots/design-320.png) — clean stacking, zero overflow, clear focus ring, visible tutorial/save/page bars at 320 px.

---

## 4. Open Defects & UX Debt (Not Fixed in This Scope)

| Severity | Area | Finding | Recommended Follow-up |
|---|---|---|---|
| **LOW** | `apps/web/src/components/Shell.tsx` | `<Header>` is still hidden on `/projects` and `/projects/new`, so users cannot open `HelpDrawer` or toggle theme directly from `/projects` (though `OnboardingHints` now accurately points to the open-project header and `/settings/preferences`). | Optionally expose a compact help/theme/settings link on `/projects` in a future polish pass. |
| **LOW** | Unused-in-app / legacy components | `ProjectSwitcher.tsx` is imported by `Header.tsx` (only rendered when `Header` is shown on `/projects`/`/projects/new`, which `Shell.tsx` hides) and `StageNavigation.tsx` is imported/tested only in `App.test.tsx` (`Header.tsx` renders its own `STAGES` nav). Both are retained because existing imports/tests reference them. | Remove or consolidate together with `Header`/`App.test.tsx` in a dedicated cleanup. |
| **INFO** | Expected hidden headings at `<= 768 px` | `audit.mjs` reports `h2:0x0` for `Projects` sidebar and `Layers`/`Inspector` panels at `320`/`390`/`768 px` because those containers are intentionally `display: none` and replaced by mobile drawers. | None required; drawers remain accessible via header/panel trigger buttons. |
| **INFO** | Polish/English copy mixing | Routes mix Polish (`Projekty`, `Nowy projekt`, `Propozycje AI`) and English (`Plan`, `Explore`, `Design`, `Review`, `Deliver`, `Connections`, `Preferences`, `Layers`, `Inspector`, `Fit selection`). Core route/nav labels and test selectors were intentionally preserved. | Align localization strategy before beta release (test long Polish strings and RTL sample text per `PRODUCT-UX.md`). |
| **INFO** | Unimplemented V3.1 surfaces | `Plan`, `Explore`, `Deliver`, and 3 cards in `Review` are honest static shells; 18/65 base screens and 4/17 supplemental surfaces are `unsupported` (deferred to M6–M9). | Keep unsupported items clearly labeled until parent tasks deliver them. |

---

## 5. Pending Human Gates

These gates **cannot** be completed or claimed by an automated agent. Do not mark C5-01 fully closed until both gates are executed by humans with raw records saved alongside this report.

### Gate A — Manual Keyboard & Assistive Technology (AT) Audit

Status: **PENDING HUMAN BLOCK**

Checklist to execute and record (tester name/date, OS, browser, AT version):
- [ ] Full keyboard-only journey (no mouse/trackpad) across all 9 routes: create project (starter kit), rename, duplicate, search/filter, move to trash, restore, open project, switch all 5 stages, create/select/edit frame on Design canvas, toggle width `320/390/768/1440`, edit component variant in Library, undo/redo, export `.lhproj`, run Review `mock-local` proposal (propose → reject → propose → approve → undo), change Preferences and reset.
- [ ] Screen reader verification on at least one desktop stack (**NVDA + Firefox/Chrome**, **VoiceOver + Safari**, or **Orca + Firefox**):
  - [ ] Landmarks (`header`, `nav`, `main`, `aside`) and `<h1>`–`<h3>` hierarchy announce cleanly.
  - [ ] All modals/drawers (`HelpDrawer`, Rename, Duplicate, Delete, Project Settings, ImportWizard, AssetPanel, mobile Layers/Library/Inspector) trap focus, announce `role="dialog"` + title, close on `Escape`, and return focus to trigger.
  - [ ] Live regions (`role="status"`, `role="alert"`) announce save/error/conflict/search count/import diagnostics/proposal status without stealing focus.
  - [ ] `LayerTree` (`role="tree"`, `aria-activedescendant`) and `Design canvas` (`role="application"`) announce meaningful labels and keyboard instructions.
  - [ ] Disabled buttons on `Connections` announce their disabled reason via `aria-describedby`.
- [ ] **200% browser zoom** and **dark theme** spot-check at `320`, `390`, `768`, `1440` (including confirming the 768 px project card fix once patched).
- [ ] **Long Polish text** and **RTL sample text** overflow/truncation check per `docs/competitive/PRODUCT-UX.md`.
- [ ] **Reduced motion** (`prefers-reduced-motion: reduce`) check.
- [ ] **Color contrast** verification (WCAG 2.2 AA: 4.5:1 normal text, 3:1 large text/UI components) in both light and dark themes.

### Gate B — 12 Consenting Participant Usability Trial

Status: **PENDING HUMAN BLOCK** (no participants recruited; no simulated or synthetic trial data recorded)

Protocol (aligned with `docs/competitive/PRODUCT-UX.md`):
- **Recruitment & ethics**: 12 consenting target participants (**4 developers**, **4 designers**, **4 builders/PMs**), recruited independently with explicit consent; store no private/personal data in the repo.
- **Tasks to observe** (record completion, time on task, errors, assistance needed, verbatim friction notes):
  1. Create a local project from blank or starter kit without account or API key.
  2. Perform a real local edit on Design canvas, undo/redo, save/reload, and export (`.lhproj` or recovery JSON).
  3. Perform a scoped edit + rollback without help (e.g., Review `mock-local` proposal approve + undo, or variant edit + undo).
- **Acceptance thresholds**:
  - `>= 10 / 12` complete first local edit and export.
  - `>= 9 / 12` complete scoped edit + rollback without help.
- **Required outputs**: anonymized participant table (role, task pass/fail, median time, errors, help count), full list of failures and accessibility findings, and re-test plan after blockers are fixed. No representativeness claim.
