# M1-07.01 — Short local start: blank or example, name, reload

Verified on `fix/recovery-ci` at `9618f28` on the actual current production build (`apps/web/dist`, Vite 8.4.4, `lh_adapter.wasm` 6,388,521 bytes) in Chromium `160.0.8195.19` on Linux x64. No app source changes were needed; no front-door blocker was found.

## Reproduce

From the repository root after `pnpm --filter web run build`:

```sh
node docs/production-plan/evidence/M1-07.01/browser-smoke.mjs
```

The script starts a local static server for `apps/web/dist` on a random `127.0.0.1` port, creates a fresh temporary persistent Chromium profile, and removes it afterwards. It writes [report.json](report.json) and [screenshots/](screenshots/).

## What the run proves

- Fresh profile opens normal `/projects` with the empty state, `Utwórz projekt` and `Ostatnie projekty`; no profile, account, API-key, or AI setup step appears (`passwordInputs: 0`, `apiKeyInputs: 0` on `/projects`, `/projects/new`, `/p/:id/plan`).
- Blank path: `/projects` → `Utwórz projekt` → blank option → name `Projekt M1-07.01 pusty` → create → `/p/:id/plan`. IndexedDB v5 project exists with storage/document revision 1, title and document title set, 0 nodes.
- Example path: `/projects` → `Utwórz projekt` → starter `kit-saas` → name `Projekt M1-07.01 przykład` → create → `/p/:id/plan`. IndexedDB v5 project exists with revision 1, 11 nodes, 1 referenced SVG asset.
- Reload on both project routes keeps the project title and workspace; on both runs `/projects` lists the projects under `Ostatnie projekty` and `Otwórz projekt` reopens the project route.
- Storage contains only `layouthero:preferences-v1` in `localStorage` and the expected IndexedDB stores (`assets`, `checkpoints`, `history`, `journal`, `projects`, `trash`); no credential-like keys and no service worker registrations.
- Network: 23 requests, all to the local `127.0.0.1` app origin; 0 external requests, 0 blocked external attempts, 0 console errors, 0 page errors, 0 failed URLs, 0 static-server misses.

Screenshots: [01 fresh projects](screenshots/01-projects-fresh.png), [02 new blank](screenshots/02-new-project-blank.png), [03 blank plan](screenshots/03-blank-project-plan.png), [04 recent blank after reload](screenshots/04-projects-recent-blank-reloaded.png), [05 blank reopened](screenshots/05-blank-reopened.png), [06 example selected](screenshots/06-new-project-example-selected.png), [07 example plan](screenshots/07-example-project-plan.png), [08 recent both](screenshots/08-projects-recent-both.png), [09 example reopened](screenshots/09-example-reopened.png).

## Network policy and RS14 boundary

The browser route blocks every request that does not target the local `127.0.0.1` app origin (or `data:`/`blob:`). This proves the flow needs no external network service or credentials while the local app origin is reachable. It is **not** a full cold offline origin restart under RS14/M5-01.

True offline limitation recorded in [report.json](report.json) `rs14ColdOfflineCheck`: the current production build has no service worker or offline cache (`serviceWorkerRegistrations: []`). After closing the local static origin server and reloading in the same Chromium profile, reload fails with `net::ERR_CONNECTION_REFUSED` and no app shell loads. Full cold offline origin restart remains open for RS14.

## Checks run

- `pnpm --filter web run build` — PASS (existing >500 kB chunk warning).
- `node docs/production-plan/evidence/M1-07.01/browser-smoke.mjs` — PASS, `ok: true`, 6 recorded steps.
- `pnpm --filter web exec vitest run src/routes/Projects.test.tsx src/App.test.tsx` — PASS, 2 files, 61 tests (existing React `act(...)` warnings only).
- Existing `docs/production-plan/evidence/M1-07/project-lifecycle.cjs` was attempted but is stale after M1-07.04: it still expects a dialog button `Usuń projekt`, while the current trash dialog confirm is `Przenieś do kosza`. Left untouched; this is not a front-door blocker.

## Scope

Automated browser evidence only; it is not K11 human cohort data and does not close M1-12 or C1-01. No app code changed. No push, merge, publishing, paid service, or subagent was used. The two pre-existing dirty parity files (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`) were left unchanged and are not part of the evidence commit.
