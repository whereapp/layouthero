# M1-07 — Local project lifecycle

The production Vite bundle passed `project-lifecycle.cjs` in Chromium with a fresh browser context. The test creates a blank project without an account, reloads the project route, renames the project without changing its ID, inspects the downloaded recovery JSON, cancels and then confirms deletion, and verifies that the deleted project's old route reports that the project is missing. Project routes open the strict IndexedDB document before rendering the workspace.

Run from the repository root with Playwright available:

```sh
pnpm --filter web exec vite build
node docs/production-plan/evidence/M1-07/project-lifecycle.cjs
```

Set `PLAYWRIGHT_PATH` when Playwright is installed outside the workspace. `CHROMIUM_PATH` is optional when using Playwright's own browser.
