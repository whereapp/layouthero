# Semantic UI library
69 component contracts (inventory, not an implemented component package). Reuse V3 design-tokens.json as base, add semantic roles without duplicating raw colors. No independent styling per screen. Use accessible primitives where practical; icon set consistent 16/20px, custom icons documented and licensed. Brand primary #6558ED; interactive light #5849D5; dark #B2A9FF; V3 text/surface values unchanged. Component tokens: control height 32/36/40/44, radius 6/8/12/16, focus outline 2px with sufficient contrast, border/hover/disabled roles, spacing 4/8/12/16/20/24/32/40/48. CSS variables theme scoped, theme system/light/dark; user-artwork variables separate. Text inputs maintain label, hint, errors; no placeholder-only label. Use semantic HTML before ARIA. No inaccessible icon-only actions.

| Group | Component | Required state families |
|---|---|---|
| Action | Button | default/hover/pressed/focus/disabled/pending; accessible label; destructive variant |
| Action | IconButton | default/hover/pressed/focus/disabled/pending; accessible label; destructive variant |
| Action | SplitButton | default/hover/pressed/focus/disabled/pending; accessible label; destructive variant |
| Action | Link | default/hover/pressed/focus/disabled/pending; accessible label; destructive variant |
| Action | ToolbarButton | default/hover/pressed/focus/disabled/pending; accessible label; destructive variant |
| Input | TextInput | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | NumberField | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Textarea | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | SearchField | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Select | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Combobox | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Checkbox | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | RadioGroup | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Switch | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | Slider | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | SegmentedControl | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | ColorPicker | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | TokenPicker | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Input | FilePicker | focus/invalid/read-only/disabled/mixed where relevant; keyboard; explicit units; error association |
| Navigation | Tabs | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | StageNavigation | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | Breadcrumb | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | ProjectSwitcher | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | SidebarItem | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | CommandPalette | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | Menu | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | ContextMenu | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Navigation | Pagination | active/hover/focus/disabled; keyboard and roving focus where appropriate |
| Structure | Panel | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | ResizeHandle | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Drawer | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Dialog | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Popover | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Tooltip | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Accordion | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Divider | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | Card | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | DataTable | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | LayerTree | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Structure | VirtualList | empty/loading/overflow/collapsed; focus restoration; no inaccessible drag-only interactions |
| Feedback | Toast | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | InlineAlert | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | StatusIndicator | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | Progress | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | Skeleton | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | EmptyState | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | ErrorState | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Feedback | ConfirmDialog | aria-live where relevant; no color-only meaning; progress denominator; recovery |
| Editor | CanvasViewport | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | SelectionBounds | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | ResizeHandleCanvas | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | GuideLine | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | Ruler | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | ZoomControl | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | InspectorSection | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | PropertyField | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | AssetTile | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | ComponentTile | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | VariantControl | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| Editor | TokenSwatch | selected/mixed/locked/hidden/invalid; coordinate scaling; keyboard equivalents |
| AI & delivery | AgentTaskCard | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | ContextChip | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | PermissionRow | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | ProposalStrip | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | DiffViewer | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | FindingRow | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | CodeViewer | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | ConnectionCard | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
| AI & delivery | ExportDialog | pending/denied/expired/stale/conflict/rejected; no secret values; explicit apply/export |
## Detailed contracts
- PropertyField: numeric string while editing, commit parsed finite value on Enter/blur, Escape restores; unit px/%/auto constrained by property, mixed placeholder never serialized; token binding changes only after confirmation if replacing a reference.
- LayerTree: stable node ID, selection independent of focus; expand/collapse, aria tree behavior, virtualize only with verified accessible semantics; drag operation previews valid insertion, keyboard move alternative.
- CanvasViewport: display transforms separate from document; use one accessible DOM overlay for editable text and controls; expose tree alternative and selected-node descriptions.
- ProposalStrip: affected count, source, status, Review; Apply disabled on stale revision; open diff without stealing inspector.
- DiffViewer: synchronized pan/zoom, before/after, operation list and evidence; include accessible textual changes; selective apply only valid dependency subset.
- ConnectionCard: configured is not connected; show last verified timestamp, errors and scopes; revoke immediately prevents new calls.
- FindingRow: rule ID, severity, viewport, revision, node and evidence; heuristic separately labeled, exception note, rerun.
## Delivery
Build stories for variants in both themes and compact/comfortable, keyboard and reduced motion. Test interaction, axe scans, visual snapshots at canonical widths. ui-states.html illustrates several priority states; remaining components require real story renders in M1–M6 before dependent features are marked complete.

## Visual specimens V3.1

See [production.html#components](../../design/master-design-v3.1/production.html#components) and [manifest](../../design/master-design-v3.1/production-manifest.json). All 69 named components have an individual specimen. The seven common visual treatments are illustrative; real semantic variants, keyboard behavior and accessibility need implemented stories and tests.
