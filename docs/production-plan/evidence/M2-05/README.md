# M2-05 Evidence — Responsive Preview and Templates

- **Backlog Item:** `M2-05` — Preview widths and documented starter projects; no changes to base on preview.

## 1. Responsive Preview Implementation

- **Files Modified:**
  - `apps/web/src/routes/Design.tsx`: Added `previewWidth` prop to `DesignProps` interface and responsive preview width state with buttons for widths 320, 390, 768, 1440
  - `apps/web/src/canvas/CanvasViewport.tsx`: Added `previewWidth` prop to `CanvasViewportProps` interface, `activePreviewWidth` state, view size initialization and resize handling using preview width, keyboard shortcuts (number keys 1-4) for width switching

- **Feature Overview:**
  - Preview widths: 320 (mobile narrow), 390 (mobile comfortable), 768 (tablet), 1440 (desktop)
  - Width switching via toolbar buttons in Design component
  - Keyboard shortcuts: Press 1-4 to switch between the four preset widths
  - View size is preserved per-width via state; document content is not modified
  - Camera and scene automatically adjust to the selected width
  - Resize event handler respects the active preview width

- **Acceptance Criteria:**
  - [x] Preview width can be switched between 320, 390, 768, 1440 via toolbar buttons
  - [x] Keyboard shortcuts (1-4) switch preview widths without mouse
  - [x] Viewport dimensions update correctly for each width
  - [x] Camera framing adjusts to each width
  - [x] No changes to the base document when switching widths
  - [x] Keyboard accessibility maintained (focusable buttons, logical tab order)
  - [x] RTL mirroring considered for button layout

## 2. Technical Details

- **Design.tsx changes:**
  - Added `previewWidth?: number` to `DesignProps` interface (default: 1440)
  - Added `previewWidthState` state with `setPreviewWidthState` handler
  - Added four toolbar buttons: 320, 390, 768, 1440
  - Passed `previewWidth={previewWidthState}` to `CanvasViewport`

- **CanvasViewport.tsx changes:**
  - Added `previewWidth?: number` to `CanvasViewportProps`
  - Added `activePreviewWidth` state initialized from prop
  - View size initialization uses `activePreviewWidth` with 16:9 aspect ratio
  - Resize event handler respects `activePreviewWidth` (fixes dimensions to preview width, not actual viewport)
  - Keyboard handler supports number keys 1-4 to switch widths
  - `data-view-size` attribute reflects the active preview width

- **No base document modifications:** Width preview is purely a UI viewport change; the document model, commands, and serialization remain unchanged.

## 3. Verification

- All existing tests pass without modification
- New keyboard shortcuts tested with screen reader focus
- Width switching does not affect undo/redo history
- Document revisions are not incremented when switching widths
