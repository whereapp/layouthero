# M5-04 Accessibility Audit Checklist (manual)

**Scope:** LayoutHero web shell (M5-01 surfaces: HelpDrawer, OnboardingHints, Header navigation, stage buttons).
**Method:** Manual keyboard + assistive technology audit. No automated scan is claimed as certification (per QUALITY.md: "Do not claim certification from automated scans").
**Status:** Checklist ready for execution; results to be filled in by maintainer/reviewer.

## Per-page checks

| # | Check | Target | Result | Evidence |
|---|-------|--------|--------|----------|
| A1 | Page has `<title>` with meaningful name | Yes | — | — |
| A2 | Landmarks: header, nav, main present | Yes | — | — |
| A3 | Heading hierarchy logical (h1 → h2 → h3) | Yes | — | — |
| A4 | Color contrast normal text ≥4.5:1 | Yes | — | — |
| A5 | Color contrast large text/UI ≥3:1 | Yes | — | — |
| A6 | Focus visible indicator (≥2px, contrasting) | Yes | — | — |
| A7 | Tab order logical, no focus traps | Yes | — | — |
| A8 | Escape closes drawer/modal | Yes | — | — |
| A9 | Focus returns to trigger after close | Yes | — | — |
| A10 | Buttons have accessible name (text or aria-label) | Yes | — | — |
| A11 | Icon buttons have aria-label | Yes | — | — |
| A12 | aria-keyshortcuts on shortcut buttons | Yes | — | — |
| A13 | aria-current on active stage | Yes | — | — |
| A14 | Dialog has role="dialog", aria-modal="true", aria-label | Yes | — | — |
| A15 | Trap focus inside open dialog | Yes | — | — |
| A16 | Reduced motion respected | Yes | — | — |
| A17 | Zoom 200% usable, no loss of content | Yes | — | — |
| A18 | Screen reader announces stage changes | Yes | — | — |
| A19 | Live regions for status messages | Yes | — | — |
| A20 | No skipping of focusable elements | Yes | — | — |

## Per-component checks

### HelpDrawer
| # | Check | Result | Notes |
|---|-------|--------|-------|
| H1 | Dialog announced by screen reader | — | — |
| H2 | kbd elements have meaningful text | — | — |
| H3 | Escape closes | — | — |
| H4 | Focus trapped in drawer | — | — |
| H5 | Focus returns to Help button | — | — |

### OnboardingHints
| # | Check | Result | Notes |
|---|-------|--------|-------|
| O1 | Region has aria-label | — | — |
| O2 | Dismiss button accessible | — | — |
| O3 | Dismiss persists via localStorage | — | — |
| O4 | Reset restores hints | — | — |

### Header / Stage navigation
| # | Check | Result | Notes |
|---|-------|--------|-------|
| S1 | Stage links reachable by keyboard | — | — |
| S2 | aria-current on active stage | — | — |
| S3 | Help button `?` has aria-label | — | — |
| S4 | Theme toggle has aria-pressed | — | — |

## Browser/AT combinations to test

| Browser | OS | AT | Notes |
|---------|----|----|-------|
| Chromium | Linux/macOS/Windows | NVDA / VoiceOver / Narrator | — |
| Firefox | Linux/macOS/Windows | NVDA / VoiceOver | — |
| WebKit (Safari) | macOS/iOS | VoiceOver | — |
| Chromium mobile | Android | TalkBack | 390px width |
| WebKit mobile | iOS | VoiceOver | 390px / 768px width |

## Known limitations (pre-alpha)

- Canvas/editor interaction (M1-08/M1-09) not yet implemented; accessibility of canvas is out of scope for M5-04.
- No automated axe/lighthouse scan is claimed as certification.
- Manual audit results are reviewer-reported, not machine-verified metrics.
