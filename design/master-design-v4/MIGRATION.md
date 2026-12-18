# Migration from V3.1 to V4

Original route IDs remain traceable to [the V3.1 inventory](../master-design-v3.1/screens.json). Each example covers part of a reference surface. A dash means the existing V3.1 reference remains the only design in this package. Product acceptance remains in [the screen matrix](../../docs/production-plan/SCREENS.md).

| ID | Surface | Area | V4 prototype example | Migration requirement |
|---|---|---|---|---|
| 1 | Welcome | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 2 | Workspace setup | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 3 | Work preference | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 4 | First project | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 5 | Connect a model | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 6 | Import wizard | Start | — | Keep setup skippable. Local work must survive provider or import failure. |
| 7 | Projects home | Projects | — | Restore last revision with current thumbnails. Never imply cloud sync for local files. |
| 8 | All projects | Projects | — | Restore last revision with current thumbnails. Never imply cloud sync for local files. |
| 9 | Templates | Projects | — | Restore last revision with current thumbnails. Never imply cloud sync for local files. |
| 10 | Project overview | Projects | — | Restore last revision with current thumbnails. Never imply cloud sync for local files. |
| 11 | Project settings | Projects | — | Restore last revision with current thumbnails. Never imply cloud sync for local files. |
| 12 | Product brief | Plan | Read sample brief | Link each requirement to a frame or show a missing-state action. |
| 13 | Audience & scenarios | Plan | — | Link each requirement to a frame or show a missing-state action. |
| 14 | Product map | Plan | — | Link each requirement to a frame or show a missing-state action. |
| 15 | Screen inventory | Plan | Inspect layer coverage only | Link each requirement to a frame or show a missing-state action. |
| 16 | Requirements & traceability | Plan | — | Link each requirement to a frame or show a missing-state action. |
| 17 | Decision memory | Plan | — | Link each requirement to a frame or show a missing-state action. |
| 18 | Canvas overview | Design | Fit, zoom and focus | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 19 | Frame & layer editing | Design | Select, move and edit five sample layers | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 20 | Auto layout | Design | — | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 21 | Responsive lab | Design | Desktop and phone compositions | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 22 | Typography & text | Design | Text and size fields | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 23 | Vector & shape tools | Design | — | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 24 | Component instance | Design | — | Keep selection on stage changes. Show only applicable inspector fields and mixed values. |
| 25 | Asset browser | Canvas tools | — | Keep keyboard alternatives and restore viewport on exit. |
| 26 | Prototype connections | Canvas tools | — | Keep keyboard alternatives and restore viewport on exit. |
| 27 | Present & preview | Canvas tools | Focus preview | Keep keyboard alternatives and restore viewport on exit. |
| 28 | Version history | Canvas tools | Undo and redo within session | Keep keyboard alternatives and restore viewport on exit. |
| 29 | Keyboard & command palette | Canvas tools | Search stages and layers | Keep keyboard alternatives and restore viewport on exit. |
| 30 | Agent workspace | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 31 | Context composer | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 32 | Task run & progress | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 33 | Visual diff | Assist | Before and after copy | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 34 | Proposal review | Assist | Apply or reject preset | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 35 | Agent permissions | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 36 | Run history & costs | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 37 | Agent error & recovery | Assist | — | Pin scope, show changes per layer and preview before applying. Preserve work on cancellation. |
| 38 | Exploration board | Explore | Three color choices | Compare the same content and zoom. Warn on stale source revisions before merging. |
| 39 | New exploration | Explore | — | Compare the same content and zoom. Warn on stale source revisions before merging. |
| 40 | Compare directions | Explore | Side-by-side color previews | Compare the same content and zoom. Warn on stale source revisions before merging. |
| 41 | Branch & merge | Explore | — | Compare the same content and zoom. Warn on stale source revisions before merging. |
| 42 | Exploration details | Explore | — | Compare the same content and zoom. Warn on stale source revisions before merging. |
| 43 | Library overview | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 44 | Color tokens | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 45 | Typography tokens | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 46 | Spacing & radius | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 47 | Component library | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 48 | Component variants | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 49 | Token audit & themes | Library | — | Preview affected instances before publishing changes. Preserve overrides. |
| 50 | Quality overview | Review | Three desktop checks | Navigate from evidence to the offending node. Rerun after edits. |
| 51 | Accessibility review | Review | — | Navigate from evidence to the offending node. Rerun after edits. |
| 52 | Coverage matrix | Review | — | Navigate from evidence to the offending node. Rerun after edits. |
| 53 | Responsive audit | Review | — | Navigate from evidence to the offending node. Rerun after edits. |
| 54 | Review findings & gate | Review | Jump to flagged layer | Navigate from evidence to the offending node. Rerun after edits. |
| 55 | Connection center | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 56 | Provider settings | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 57 | MCP server setup | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 58 | MCP client setup | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 59 | Tool registry & logs | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 60 | Local bridge & plugins | Connections | — | Report actual capability, granted scope and last test. Provide revoke and retry. |
| 61 | Handoff overview | Deliver | — | Separate downloadable local artifacts from external writes. Block unsupported promises. |
| 62 | Inspect & code | Deliver | CSS fragments | Separate downloadable local artifacts from external writes. Block unsupported promises. |
| 63 | Component mapping | Deliver | — | Separate downloadable local artifacts from external writes. Block unsupported promises. |
| 64 | Export & diagnostics | Deliver | Download sample JSON | Separate downloadable local artifacts from external writes. Block unsupported promises. |
| 65 | Git & delivery checklist | Deliver | — | Separate downloadable local artifacts from external writes. Block unsupported promises. |
