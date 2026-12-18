# M5-04 UX / Cohort Study Plan

**Scope:** LayoutHero alpha shell (M5-01 surfaces: HelpDrawer, OnboardingHints, stage navigation, keyboard shortcuts).
**Method:** Moderated cohort study, ≥5 participants, mixed roles (designer, developer, beginner).
**Status:** Plan ready; execution and results to be recorded separately (no fabricated metrics).

## Participant roles (≥5 total)

| Role | Count | Focus |
|------|-------|-------|
| Designer | ≥1 | Visual clarity, tool discovery, shortcuts |
| Developer | ≥1 | Keyboard navigation, focus, technical clarity |
| Beginner | ≥1 | Onboarding, first-use clarity, help discovery |
| Product | ≥1 | Stage navigation, overall flow |
| Accessibility reviewer | ≥1 | Keyboard-only, screen reader, contrast |

## Tasks (J1–J5)

| Task | Description | Success criterion |
|------|-------------|-------------------|
| J1 | Open app, discover and open Help drawer via `?` button | Help drawer opens, shortcuts visible |
| J2 | Dismiss onboarding hints, then restore them | Hints dismissed; restored via Help drawer button |
| J3 | Navigate through all five stages and return to Projects | All stages reachable; URL updates |
| J4 | Complete flow using only keyboard (Tab, Escape, shortcuts) | Core navigation operable without mouse |
| J5 | Change theme (light/dark) via ThemeToggle | Theme toggles; aria-pressed updates |

## Metrics to collect (objective, not fabricated)

| Metric | Definition | Collection method |
|--------|------------|-------------------|
| Completion rate | % of participants completing each task | Observation |
| Time on task | Seconds to complete J1–J5 | Timed |
| Errors | Misclicks, wrong navigation, abandoned tasks | Observation + notes |
| Subjective ease | 1–5 rating per task (SUS-style) | Post-task survey |
| Visual clarity | 1–5 rating for layout/label clarity | Post-task survey |

## Reporting format

- Per-task table: completion %, median time, error count, mean ease/clarity rating
- Quotes/observations (verbatim, anonymized)
- Blocker list with severity and reproducibility
- Screenshots of issues (stored separately, not in repo if they contain PII)

## Known limitations (pre-alpha)

- Canvas/editor (M1-08/M1-09) not implemented; editor UX out of scope.
- No AI provider integration in local-first mode; AI-related UX out of scope.
- Results are cohort-specific, not generalizable.
- No statistical significance claimed (n=5 is exploratory).
