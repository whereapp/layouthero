# M1-10.01 — Command palette and text-field shortcut isolation

Verified the existing command palette, focus restoration, tool shortcuts, inline editor and inspector fields against V4 M1-10.01; no production-code gap was found. `CommandPalette`, `EditorChrome`, `EditorDialog`, `inputGuard`, `CanvasViewport`, `InlineTextEditor` and `InspectorPanel` already keep plain shortcuts and IME composition inside text inputs, execute available commands from the keyboard, keep unavailable commands inert, and restore focus on Escape where applicable. The change adds focused regression tests and genuine-Chromium evidence only.

## Verification

Environment: Node.js v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, base commit `f0ff4c76ede7d487b7b94fc9df093fe380c3a6d1`.

- Focused tests: `pnpm --filter web exec vitest run src/editor/editor.test.tsx src/canvas/canvas.test.tsx` — 80 passed, including 2 new M1-10.01 tests in `editor.test.tsx`:
  - `restores palette focus on Escape while unavailable commands stay inert`: palette opened from `Polecenia` restores that button on Escape; opened from the canvas restores canvas focus; unavailable `Pióro` stays inert for click and Enter, shows `aria-disabled="true"` with its reason, keeps focus in search and leaves revision, rows and tool unchanged; canvas `t` selects Text after Escape.
  - `keeps T and IME inside inline and inspector text fields, then restores canvas focus and selects Text with T`: plain `t` and `Ctrl+K` stay inside the inline textarea and inspector textarea; composition events and `keyCode 229` do not leak; inline Escape discards the draft, restores canvas focus and then `t` selects Text; inspector Escape reverts the field draft without changing the tool or revision; IME text stays local.
- `pnpm run lint` and `pnpm run typecheck` — passed (the root typecheck script is the workspace lint/typecheck command).
- `pnpm run build` — passed.
- Browser proof: `node docs/production-plan/evidence/M1-10.01/browser-smoke.mjs`
  - Serves production `apps/web/dist` on `127.0.0.1` with real `lh_adapter.wasm` (`6,388,521` bytes); no external requests, console/page errors, failed URLs or static misses.
  - Ordinary route: `/projects` → `/projects/new` → `/p/:projectId/plan` → `/p/:projectId/design/:pageId`.
  - On the focused canvas, `t` selected `Text (T)` and Enter created the text layer, advancing revision `1→2` with one row (`Tekst 1, text`).
  - Command palette: `Control+K` focused the search box; searching `powiększ` showed an available selected `Powiększ` option; Enter executed the zoom command (camera zoom `3.550→4.438`), closed the palette, restored canvas focus, kept `Select (V)` active and left revision `2` unchanged.
  - Escape focus restoration: palette opened from the `Polecenia` button restored focus to that button; palette opened from the canvas restored canvas focus, and the next `t` selected `Text (T)`.
  - Unavailable command: searching `pióro` showed `aria-disabled="true"` and `Pióro jest poza zakresem tego etapu.`; Enter kept the palette open with focus still in search, left revision `2`, rows, selection state and `Select (V)` unchanged, and opened no canvas draft.
  - Palette IME isolation: CDP composition (`にほん`) stayed in the search field, `Control+K` during composition did not close the palette, and committing `日本` stayed in search without changing the tool, revision or draft state.
  - Inline text: typing `t` produced `t`; `Control+K` opened no palette; CDP IME composition produced `tにほん` during composition and `t日本` after commit while `Select (V)` stayed active, revision stayed `2`, rows stayed `1`, and the committed inspector value stayed empty; `Control+K` during composition had no effect. Escape closed the inline editor, restored canvas focus, discarded the draft (committed inspector value stayed empty, revision stayed `2`), and the next `t` selected `Text (T)`.
  - Inspector text field: typing `t` produced `t`; `Control+K` opened no palette; CDP IME composition produced `tにほん` during composition and `t日本` after commit while `Select (V)` stayed active, revision stayed `2`, rows stayed `1`, and no draft or palette appeared; `Control+K` during composition had no effect. Escape reverted the local draft to the committed empty value without changing the tool or revision; focus stayed in the inspector textarea (existing inspector draft-cancel behavior; canvas focus restoration applies to the inline editor and palette, verified above).
  - Result: [report.json](report.json).
  - Screenshots: [available command](screenshots/01-palette-available-command.png), [unavailable command](screenshots/02-palette-unavailable-command.png), [Escape then T selects Text](screenshots/03-palette-escape-canvas-t-selects-text.png), [inline T/IME isolation](screenshots/04-inline-t-ime-isolation.png), [inline Escape canvas focus and T](screenshots/05-inline-escape-canvas-t-selects-text.png), [inspector T/IME isolation](screenshots/06-inspector-t-ime-isolation.png).

## Scope notes

This evidence covers M1-10.01 only. It does not mark the parent M1-10 or the broader M1-12 gate complete. The project uses synthetic local test data; no real user project data or external service is used. The two pre-existing dirty parity JSON files remain untouched and uncommitted.
