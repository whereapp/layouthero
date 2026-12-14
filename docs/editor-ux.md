# Web studio: UX proposal

## Core journey

New project → choose blank canvas or guided brief → edit frames and components → ask AI for a scoped variation → inspect the proposed diff → apply or discard → save/export.

## Desktop workspace

```text
+------------------------------------------------------------------+
| LayoutHero / Project   Design | Prototype | Code | Review   Share |
+--------------+--------------------------------+------------------+
| Pages        |                                | Properties / AI  |
| Layers       |          Infinite canvas       | Selection        |
| Components   |          Frame A   Frame B     | Layout / Style   |
| Tokens       |                                | Agent proposals  |
|              |        [Select Frame Text ...] | Apply / Discard  |
+--------------+--------------------------------+------------------+
| Connection status       Undo / Redo          Zoom       Activity |
+------------------------------------------------------------------+
```

Proposed dimensions: 48–56px top bar, 240px left panel, 320–360px right panel, resizable and collapsible. Canvas remains the primary surface. Use a dark/light neutral interface, an accent for selection and primary actions, visible focus, and consistent 4px spacing increments. Brand colors are not final.

## Screens and states

| Screen | Purpose |
| --- | --- |
| Projects | Create, open, import, recent files, empty state |
| Studio | Layers, canvas, inspector, keyboard shortcuts, history |
| AI panel | Prompt, scoped context, model selection, streaming status, proposed changes |
| Integrations | Providers, MCP connections, capabilities, permissions and errors |
| Design system | Tokens, components, variants and usage |
| Review | Layout/accessibility findings, affected nodes, suggested corrections |
| Export | Format, preview, diagnostics, downloadable files |

For every network action include loading, cancellation, timeout, failure and retry states. Empty canvas must work without configuring AI. Show what data is shared before a remote provider call. Highlight changed nodes and make undo easy.

## Accessibility and responsive behavior

Use keyboard-operable controls and layer tree, meaningful labels, focus management, reduced motion support, contrast checks and non-color status cues. On small screens collapse side panels into drawers; prioritize viewing, review and simple edits. Tablet and fully native experiences are future milestones.

## First usability test

Ask a first-time user to create a frame, add text, adjust spacing, save and reopen the project, then preview and reject an AI change. Record success, confusion points and completion time without inventing target results.
