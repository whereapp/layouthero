import "./canvas.css";

export { CanvasViewport, type CanvasViewportProps } from "./CanvasViewport.tsx";
export { InlineTextEditor, type InlineTextEditorProps } from "./InlineTextEditor.tsx";
export { LayerTree, type LayerTreeProps } from "./LayerTree.tsx";
export { InspectorPanel, type InspectorPanelProps } from "./InspectorPanel.tsx";
export {
  MultiSelectionInspector,
  type MultiSelectionInspectorProps,
} from "./MultiSelectionInspector.tsx";
export { applyCanvasCommand, previewCanvasCommand } from "./connectCanvas.ts";
export {
  createFrameCommand,
  nextFrameName,
  createRectCommand,
  nextRectName,
  createEllipseCommand,
  nextEllipseName,
  createTextCommand,
  nextTextName,
  createNodeCommand,
  type FrameCommand,
  type NodeCommand,
} from "./frameCommand.ts";
export {
  updateNodeCommand,
  updateNodesGeometryCommand,
  geometryFieldBlockReason,
  supportsInspectorGeometry,
  MULTI_GEOMETRY_FIELDS,
  setLayoutCommand,
  setStyleCommand,
  moveNodeOrderCommand,
  deleteNodeCommand,
  type MultiGeometryField,
  type NodeCommandResult,
} from "./nodeCommand.ts";
export {
  boundsForIds,
  boundsForPage,
  describeSelectionBlock,
  marqueeSelectable,
  rectsIntersect,
  selectionBlock,
  toggleSelection,
  topmostSelectable,
  worldToLocalRect,
  type SelectBlock,
  type SelectBlockReason,
  type SelectHit,
} from "./selection.ts";
export {
  collectSnapTargets,
  snapMoveRect,
  snapPoint,
  snapResizeRect,
  DEFAULT_SNAP_THRESHOLD_PX,
  type SnapBox,
  type SnapGuide,
  type SnapHandle,
  type SnapOptions,
  type SnapResult,
} from "./snap.ts";
export {
  clampZoom,
  fitBounds,
  normalizeRect,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
  MIN_ZOOM,
  MAX_ZOOM,
} from "./camera.ts";
export { surfaceForPage, MAX_RENDER_SURFACE, type SurfaceSize } from "./surface.ts";
export {
  assertWasmBytes,
  loadCanvasRenderer,
  openCanvasRenderer,
  wasmMissingDiagnostic,
  WASM_ASSET_PATH,
} from "./wasmArtifact.ts";
export type { Camera, CanvasBatch, CanvasTool, Rect, SceneBox } from "./types.ts";
