# M5-01 Evidence — Production states and visual QA

**Backlog Item:** `M5-01` — Production states and visual QA.
**Stage:** M5.
**Depends:** `M4-06` (Delivery gate — complete).
**Status:** Complete.

## Scope

M5-01 implements production-state UI surfaces for alpha screens per SCREENS.md:

| Surface | Owner | Required states | Implemented |
|---------|-------|-----------------|-------------|
| Help, shortcut reference, onboarding hints | M5-01 | first use, dismissed, reopen | Yes |
| Help, shortcut reference, onboarding hints | M5-01 | first use, dismissed, reopen | Yes |

## Files

- `apps/web/src/components/HelpDrawer.tsx` — modal drawer with keyboard shortcut reference (grouped by Narzędzia/Edycja/Widok), onboarding restore button, about section
- `apps/web/src/components/OnboardingHints.tsx` — first-use hints (Welcome, Skróty klawiaturowe, Motyw i gęstość), dismiss with localStorage persistence, reset support
- `apps/web/src/components/HelpDrawer.test.tsx` — 6 tests (dialog rendering, shortcut groups, kbd elements, onboarding section, about section, closed state)
- `apps/web/src/components/OnboardingHints.test.tsx` — 4 tests (hints shown, dismiss + localStorage, dismissed state, modifier label)
- `apps/web/src/components/Header.tsx` — `onOpenHelp` prop, Help button (`?`) in header actions
- `apps/web/src/components/Shell.tsx` — `onOpenHelp` prop forwarded to Header
- `apps/web/src/App.tsx` — `helpDrawerOpen` state, HelpDrawer overlay, OnboardingHints overlay, `modifierLabel` passed to hints
- `apps/web/src/index.css` — styles for help drawer, kbd elements, onboarding hints (light/dark theme responsive)

## Shortcuts documented (from `apps/web/src/editor/commands.ts`)

| Group | Shortcut | Action |
|-------|----------|--------|
| Narzędzia | V | Select |
| Narzędzia | F | Frame |
| Narzędzia | R | Prostokąt |
| Narzędzia | O | Elipsa |
| Narzędzia | T | Tekst |
| Narzędzia | H | Ręka (pan) |
| Edycja | Mod+Z | Cofnij |
| Edycja | Mod+Shift+Z | Ponów |
| Edycja | Mod+S | Zapisz lokalnie |
| Edycja | Mod+K | Polecenia (paleta) |
| Edycja | Delete | Usuń zaznaczenie |
| Widok | + | Powiększ |
| Widok | - | Pomniejsz |
| Pomoc | Escape | Zamknij pomoc |

## Verification

```
pnpm run typecheck  — 0 errors (15 workspaces)
pnpm --filter web test  — 173 passed (173)
pnpm test             — all TS tests pass
pnpm run build        — OK
cargo test            — all Rust tests pass
```

## Limitations

- HelpDrawer is rendered as an overlay in App.tsx (not yet wired to a persistent open/close state across navigation).
- OnboardingHints uses localStorage key `layouthero:onboarding-dismissed-v1`; no server-side sync.
- Visual QA screenshots per route/width/theme are referenced in SCREENS.md state evidence checklist but not captured as artifacts in this milestone.
- No production routes are claimed beyond the shell; canvas/editor states remain M1-08/M1-09.

## Next

M5-02 (Optional self-host packaging and storage) or M5-03 (Security and privacy release audit), both depend on M4-06/M5-01.
