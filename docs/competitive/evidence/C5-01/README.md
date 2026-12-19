# C5-01 — Alpha State and Accessibility Audit

Status: **Automated audit complete; manual human gates PENDING**

## Acceptance Criteria Mapping

| Criterion | Status | Evidence |
|---|---|---|
| Original V3.1 required state inventory mapped to real supported routes | Complete | [route-state-matrix.json](route-state-matrix.json) (65 base screens from `design/master-design-v3.1/screens.json` + 17 supplemental surfaces / 72 states from `design/master-design-v3.1/production-manifest.json`) |
| No simulated successful actions | Fixed & verified (within allowed scope) | Fixed `HelpDrawer` restore-hints no-op, removed dead `Przywróć podpowiedzi` button in `OnboardingHints`, removed duplicate broken inline rename form in `Projects`, clarified `mock-local` preview in `Review`, added `aria-describedby` disabled reasons in `SettingsConnections` |
| 4-width automated smoke (320/390/768/1440) | Complete (768px project card CSS defect fixed in parent follow-up; audit rerun passed) | [audit.mjs](audit.mjs), [a11y-smoke-report.json](a11y-smoke-report.json), `screenshots/*.png` (20 screenshots across 5 routes × 4 widths) |
| Manual keyboard/AT audit | **PENDING HUMAN GATE** | Checklist in [ux-report.md](ux-report.md#pending-human-gates) |
| 12 consenting user trial | **PENDING HUMAN GATE** | Protocol & checklist in [ux-report.md](ux-report.md#pending-human-gates) |

## Files in This Directory

- `README.md` — this index and gate status summary.
- `route-state-matrix.json` — machine-readable mapping of all 65 V3.1 base screens and 17 supplemental surfaces (72 states) to live routes in `apps/web/src/App.tsx`.
- `ux-report.md` — full audit findings, code fixes applied, remaining defects (including the 768px project card overlap), and pending human gate checklists.
- `audit.mjs` — runnable Playwright script checking all 9 routes × 4 widths (`320`, `390`, `768`, `1440`) for overflow, landmarks, headings, accessible names, disabled-button reasons, collapsed titles, Tab focus indicators, and key anti-simulated-success flows.
- `a11y-smoke-report.json` — raw output from the Playwright run against the built `apps/web/dist`.
- `screenshots/` — 20 PNG captures (`projects`, `design`, `review`, `settings-connections`, `settings-preferences` × 4 widths).

## Reproducing the Automated Audit

```bash
pnpm --filter web run build
node docs/competitive/evidence/C5-01/audit.mjs
```

Requires Playwright and Chromium (discovered via `PLAYWRIGHT_PATH` / `CHROMIUM_PATH`, workspace `node_modules/playwright`, `~/.npm/_npx`, and `~/.cache/ms-playwright`).

## V3.1 Inventory Summary

From `route-state-matrix.json`:

- **65 V3.1 base screens**: `18` supported, `16` partial, `9` static-shell, `4` disabled-stub, `18` unsupported (deferred to M6–M9 / not yet wired in web UI).
- **17 supplemental surfaces (72 states)**: `8` supported, `3` partial, `2` disabled-stub, `4` unsupported.

## Note on Scope

- Uncommitted changes already present in the repository were preserved.
- No changes were made to `C5-02`/`C5-03`/`C5-04`, `packages/*`, `package.json`, or `pnpm-lock.yaml`.
- The 768px `.lh-project-card` CSS collapse defect was fixed in parent follow-up: `apps/web/src/index.css` now stacks the card at `max-width: 768px`; `pnpm --filter web run build`, lint and `node docs/competitive/evidence/C5-01/audit.mjs` were rerun with `ok: true`, zero collapsed project titles and zero overflow at all 4 widths (see regenerated `a11y-smoke-report.json`).
- Follow-up LOW accessibility fixes applied and verified: added unique-ID `aria-describedby` + `title` disabled reasons to `"Utwórz projekt"` (`apps/web/src/routes/Projects.tsx`), `"Zapisz"` (`apps/web/src/routes/ProjectDesign.tsx`), and `"Fit selection"` (`apps/web/src/canvas/CanvasViewport.tsx`), plus clarified theme-switching copy in `apps/web/src/components/OnboardingHints.tsx`. Rebuilt and re-ran `audit.mjs` (`ok: true`, `disabledNoReasonCells: []`, `emptyProjectsState.disabledWithoutReason: []`). Remaining low-severity findings are documented in [ux-report.md](ux-report.md).
