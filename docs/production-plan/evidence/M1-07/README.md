# M1-07 — Local project lifecycle

The production Vite bundle passed `project-lifecycle.cjs` in Chromium `160.0.8195.19` on Linux x64 with a fresh browser context and real IndexedDB v5. The test creates a blank project without an account, reloads the project route, renames the project without changing its ID, creates a frame through the WASM canvas, saves and reloads it, exports and checks the recovery JSON, cancels the move-to-trash dialog, confirms `Przenieś do kosza`, verifies the persisted `trash` record, restores the project and checks its document and route, cancels permanent deletion, and confirms permanent deletion of the synthetic E2E project. It then verifies that the old route reports that the project is missing. Project routes open the strict IndexedDB document before rendering the workspace.

The script writes [report.json](report.json) with the observed steps and environment. Last local run: `fix/recovery-ci` at `b398d37`, 9 steps, `ok: true`.

Run from the repository root after building the production bundle:

```sh
pnpm --filter web run build
node docs/production-plan/evidence/M1-07/project-lifecycle.cjs
```

Set `PLAYWRIGHT_PATH` when Playwright is installed outside the workspace. `CHROMIUM_PATH` is optional; without it the script uses the newest Playwright Chromium cache under `~/.cache/ms-playwright`.

Scope: automated browser evidence only on synthetic E2E data. It does not close K11/M1-12 and was not pushed, merged or published. Pre-existing dirty parity files are not part of this evidence.
