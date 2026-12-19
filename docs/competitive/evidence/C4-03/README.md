# C4-03 — Verified delivery bundle from CLI

Status: automated bundle passed; manual keyboard review is pending.

- New command: `layouthero bundle <file> --out <dir> [--requirements <json>] [--screenshot <frame>=<png>]`.
- Bundle contains: `manifest.json`, `tokens.json`, `issues.json`, `archive.lhproj`, `source/*` (HTML/CSS/React), `screenshots/*.png`.
- Requirement mapping: requirement → page/screen → frame → source node IDs. Unknown frame → `blocked`; missing screenshot → `partial` with `SCREENSHOT_MISSING` (no silent degradation).
- Test: `packages/cli/src/c4-03.test.ts` — 2 tests pass; artifacts in `bundle/`, `requirements.fixture.json`, `report.json`.
- Keyboard checklist: `keyboard-review.md` — **pending human sign-off**; the agent did not perform the manual keyboard review.
