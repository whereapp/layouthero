# M1-07.02 — Work preferences and optional project tutorial

Implemented on top of `fix/recovery-ci` at `8d0f95d` without touching the two pre-existing dirty parity files (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`).

## Changes

- **App preferences** in `apps/web/src/preferences.ts`: persisted `theme` (`light`/`dark`/`system`) and `density` (`compact`/`comfortable`) in `localStorage` under `layouthero:preferences-v1`.
  - On startup, a missing or invalid theme persists the resolved working theme (system preference, otherwise light) while preserving valid fields and unknown user fields.
  - `SettingsPreferences` (`Change theme`, `Change density`, `Reset preferences`) is now functional; the header `ThemeToggle` persists the chosen theme.
  - Chrome applies `dark` class and `data-theme`/`data-density` on the document; project documents are not touched.
  - All `localStorage` reads/writes are guarded with `try/catch` (`safeStorageGet`/`safeStorageSet`/`safeStorageRemove`).
- **Optional project tutorial** in `apps/web/src/tutorial.ts`:
  - Three steps stored per project under `layouthero:tutorial-v1`; a project with no record starts at step 1 of 3 on first open.
  - `Dalej` advances, `Przerwij` pauses and saves the next step, `Pomiń samouczek` skips, `Zakończ` completes. Existing project records are preserved when another project is updated.
  - `OnboardingHints` renders the tutorial panel (reusing its styles/card), and `HelpDrawer` shows project tutorial status and `Wznów samouczek` / `Uruchom samouczek ponownie` / `Rozpocznij samouczek`.
  - Resuming from Help returns to the saved step on the same project route; no project is re-created.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, Linux x64.

- Focused tests:
  - `pnpm --filter web exec vitest run src/preferences.test.tsx src/tutorial.test.ts src/components/OnboardingHints.test.tsx src/components/HelpDrawer.test.tsx src/App.test.tsx` — **5 files, 67 tests passed**.
    - `preferences.test.tsx` (5): missing theme persists resolved working theme (dark via system preference) while preserving density and unknown user field; initial default theme/density persisted; theme/density cycling and reset; throwing `localStorage` guard; `App` loads dark/compact from storage and theme toggle persists light while preserving fields.
    - `tutorial.test.ts` (4): unseen project starts at step 1 and advances to completion; pause after step 1 persists and resumes at step 2 from a fresh read; completed/skipped restart at step 1 and other projects stay intact; invalid stored data and throwing `localStorage` are ignored safely.
    - `OnboardingHints.test.tsx` (7): existing hint behaviors plus throwing `localStorage` guard, tutorial next/pause/skip actions, and finish button on last step.
    - `HelpDrawer.test.tsx` (8): existing shortcut/onboarding/about checks plus paused status resume at step 2 and completed/not-started labels.
    - `App.test.tsx` (43): existing coverage plus functional settings preferences persistence/reset; the older "preferences buttons are disabled" expectation was replaced because those controls are now implemented.
- `pnpm run typecheck` (workspace lint alias) — passed.
- `pnpm run build` — passed (production `apps/web/dist` with WASM).
- Browser proof: `node docs/production-plan/evidence/M1-07.02/browser-smoke.mjs` — **passed**, `ok: true`, 9 recorded steps, no external requests, console errors, page errors, failed URLs or server misses.
  - Fresh persistent Chromium profile: startup persisted working theme `light` and density `comfortable` under `layouthero:preferences-v1`.
  - Created blank project offline at `/p/:projectId/plan`; tutorial appeared at `Krok 1 z 3` (`Etapy projektu`), stored baseline project revision 1.
  - Clicked `Dalej` to `Krok 2 z 3`, then `Przerwij`: tutorial hidden, stored record `{ status: "paused", step: 1 }`.
  - Header theme toggle set dark; Preferences `Change density` set compact; stored preferences became `{ theme: "dark", density: "compact", customUserField: "keep-me" }`; an unrelated localStorage key stayed `"keep-me"`.
  - Full reload of the same project URL: dark/compact chrome restored, tutorial stayed hidden, Help showed `Samouczek wstrzymany na kroku 2 z 3.`.
  - Clicked `Wznów samouczek`: Help closed, tutorial reopened at `Krok 2 z 3` (`Pierwszy element`) on the same project ID and route; stored IndexedDB project/document was byte-for-byte identical to the baseline and project count stayed 1.
  - Completed tutorial (`completed` step 2), reopened Help (`Samouczek ukończony...`), restarted from Help at `Krok 1 z 3`, then skipped (`skipped` step 0); stored document stayed unchanged.
  - Blocked `localStorage` in real Chromium (`Storage.prototype` get/set/remove throw via init script) and reloaded: project still opened from IndexedDB, chrome fell back to light/comfortable, theme toggle worked in memory, tutorial actions did not crash (progress cannot persist while storage is blocked), and stored project stayed unchanged.
  - Result: [report.json](report.json).
  - Screenshots: [tutorial step 1](screenshots/01-tutorial-step-1.png), [dark/compact preferences](screenshots/02-preferences-dark-compact.png), [Help resumes paused tutorial](screenshots/03-help-resumes-paused-tutorial.png), [resumed step 2 on same project](screenshots/04-resumed-step-2-same-project.png), [Help with completed tutorial](screenshots/05-help-completed-tutorial.png), [blocked localStorage guard](screenshots/06-storage-blocked-guard.png).

## Scope notes and gaps

- Covers V4 M1-07.02 only. It does **not** mark the broader M1-12 gate or any parent milestone complete.
- The tutorial is guidance text with progress persistence; it does not verify that the user performed each action on the canvas.
- Preferences and tutorial state are local to the browser profile and are not synchronized across tabs or devices.
- When browser storage is blocked, preferences and tutorial progress fall back to defaults for the session and cannot be persisted; the app remains usable and the document is unaffected.
- The existing M1-07 lifecycle and M1-10.02 browser scripts were not re-run as part of this change.
- No push, merge, publishing, paid service or subagent was used.
