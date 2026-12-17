# LayoutHero V4 · Forma design review

Design candidate for the public UI, 17 December 2026. Open [index.html](index.html) locally with form.webp beside it. The five-stage navigation stays compatible with V3.1. The sample artwork is original procedural geometry rendered for this study.

![Desktop editor](desktop.jpg)

[Dark theme with phone preview](dark.jpg) · [Mobile inspector entry](mobile.jpg) · [All 65 route decisions](MIGRATION.md) · [Live tracker](https://github.com/whereapp/layouthero/issues/2)

## Try a complete edit
Select Headline, drag or use arrows, then change the copy and leave the field. Use Explore to apply Iris. Compare the phone layout, then open Assist to approve or reject a preset label change. Undo and redo. Clear the headline, open Review, select Inspect and repair the missing copy. Deliver exports sample JSON and shows desktop CSS fragments. Use Cmd/Ctrl K to jump to a layer. The theme button changes only the editor chrome.

## Handoff for PR #5 and subsequent work
Examined the React Design route on PR #5 at 90ee77a. This folder can land independently. Keep the existing React router, document identity, Rust renderer, command history and persistence. The HTML stores a small private demo in browser storage when available. Never migrate its arrays or copy its DOM mutation code into the application.

1. M1-05 / M1-08 — apply the shell via existing Header, StageNavigation, EditorChrome and CanvasViewport. Start behind a reversible appearance preference. Keep all existing tools and shortcuts. Preserve selection, project, branch, revision and viewport. Test switching back to V3.1 on the same saved document without conversion.
2. M1-09 / M1-10 — connect LayerTree and InspectorPanel to the same selection. Preview numeric input, validate before commit, apply one command on pointer-up, cancel with Escape, preserve IME composition. Restore focus after drawer close. Keep keyboard layer navigation and support mixed values.
3. M2-05 / M6-04 — use real constraints for device widths and actual branch previews for directions. The sample uses preset mobile coordinates and color alternatives only. Do not equate palette selection with exploration of alternative flows.
4. M3-05 / M4-01 — replace the preset with scoped proposals bound to the current revision. Preview structural and visual changes. Stale or denied proposals must preserve the document. Bind findings to actual node IDs, severity, viewport and revision. The three demo rules cover blank text, text below 14 px and limited horizontal/origin bounds. They miss clipping, collisions and many accessibility defects.
5. M4-02 / M4-06 — connect verified export artifacts. The study has no code build, network, live AI, collaboration or Git integration. Artwork links are illustrative. No task is closed by this reference.

## Visual and release criteria
Desktop uses a 60 px header, 228 px tree and 268 px inspector, a floating tool strip and neutral dotted workspace. Retain resize handles in production. At 920 px or narrower use mutually exclusive drawers. At 740 px or narrower move stages to the second row, default to the phone composition and prioritize review. Support keyboard access to all commands, touch targets of 44 px where practical, high contrast, 200% zoom, long localized labels and reduced motion. Avoid separate beginner/pro modes until users demonstrate the need. Defaults should hide irrelevant properties.

Carry forward the [69 specimens and 72 supplemental scenarios](../master-design-v3.1/production-manifest.json). Before public release implement applicable empty, pending, failure, offline, denied and read-only states in React. Test real documents, crash recovery, conflicting edits, export, browser and OS accessibility. Validate the existing K11 cohort with 12 participants and compare the same tasks against V3.1 in counterbalanced order. Record success, time, misclicks, undo and qualitative blockers. Keep the existing acceptance thresholds and investigate regressions before enabling V4 by default.

## Prototype verification
Run python check.py with Playwright and its Chromium installed, or set CHROMIUM_PATH to the browser binary. Chromium 158.0.8127.0 passed the supplied smoke checks on 1440×900, 1280×800, 1024×768, 768×1024, 390×844 and 320×680. Checks cover stage navigation, document horizontal overflow, palette selection, preset approval, undo/redo, persistence, theme and preview commands, viewport toggles, clearing copy, a review finding and JSON download. This does not establish production accessibility, full layout correctness, Safari behavior or usability with real users.
