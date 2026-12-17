# M1-05 — Cloud Studio shell verification

The production web build was exercised in headless Chromium at 1440, 1280, 768 and 390 CSS pixels. The checked routes use the Atlas workspace. The Plan-to-Design transition keeps the workspace, all five stage links are present and there were no uncaught page errors.

The Projects drawer at 768 and 390 pixels opens from the keyboard, lets users tab through the navigation and close button, closes with Escape and restores focus to the menu trigger. The Design workspace shows Layers and Inspector alongside the canvas at 1440 and 1280 pixels. At 768 and 390 pixels the panels open as dialogs, contain their empty states and restore focus after Escape. The screenshot filenames identify the viewport width and, where applicable, the open panel.

The web TypeScript check, 51 web tests (42 shell/route/component tests and 9 storage tests) and production build passed. The canvas tools are disabled until editing is implemented. No real layer operations, inspector editing, or contextual AI are part of this verification.
