import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult, TextBody } from "@layouthero/core";
import { PINNED_FONT_ID, effectiveArtworkTheme, toJson } from "@layouthero/core";
import type { RendererScene, RustRenderer } from "@layouthero/renderer";
import { fitBounds, normalizeRect, panBy, screenToWorld, worldToScreen, zoomAtPoint } from "./camera.ts";
import "./canvas.css";
import {
  DEFAULT_TEXT_FONT_SIZE,
  createEllipseCommand,
  createFrameCommand,
  createRectCommand,
  createTextCommand,
  nextEllipseName,
  nextFrameName,
  nextRectName,
  nextTextName,
  type NodeCommand,
} from "./frameCommand.ts";
import { InlineTextEditor } from "./InlineTextEditor.tsx";
import { updateNodeCommand } from "./nodeCommand.ts";
import {
  deepHitStack,
  enterGroupHit,
  exitSelectionToParent,
  nextDeepHit,
  type DeepHit,
} from "./deepSelect.ts";
import { duplicateSelectionCommand, type DuplicateMemory } from "./duplicate.ts";
import { Minimap } from "./Minimap.tsx";
import {
  boundsForIds,
  boundsForPage,
  describeSelectionBlock,
  marqueeSelectable,
  selectionBlock,
  toggleSelection,
  topmostIds,
  topmostSelectable,
  worldToLocalRect,
  type MarqueeMode,
} from "./selection.ts";
import {
  collectSnapTargets,
  snapMoveRect,
  snapPoint,
  snapResizeRect,
  type SnapGuide,
  type SnapHandle,
} from "./snap.ts";
import { surfaceForPage } from "./surface.ts";
import { collectVisibleLayoutGrids } from "./layoutGrid.ts";
import { collectVisibleBaselineGrids } from "./baselineGrid.ts";
import {
  buildOutlineSceneNodes,
  collectOutlineShapes,
  pickOutlineStrokeHit,
} from "./outline.ts";
import {
  PIXEL_GRID_MIN_ZOOM,
  buildPixelPreviewDocument,
  computePixelGridLines,
  isPixelPreviewSceneValid,
  normalizeSceneBoxesFromRaster,
  targetRasterSize,
  type PixelPreviewScale,
} from "./pixelPreview.ts";
import { PointerFrameQueue } from "./frameQueue.ts";
import { collectImageLayers, drawImageLayers, releaseAssetImages } from "./assetLayers.ts";
import type { Camera, CanvasBatch, CanvasTool, Rect, SceneBox } from "./types.ts";
import { loadCanvasRenderer } from "./wasmArtifact.ts";

const HANDLES: readonly SnapHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const DRAG_THRESHOLD_PX = 3;
const HANDLE_HIT_RADIUS_PX = 7;
const EMPTY_ASSET_URLS: Readonly<Record<string, string>> = {};

interface Draft {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

type PointerGesture =
  | {
      kind: "move";
      pointerId: number;
      nodeId: string;
      startClientX: number;
      startClientY: number;
      startWorld: { x: number; y: number };
      initialRect: Rect;
      moved: boolean;
      blockedReason: string | null;
      lastWorld?: { x: number; y: number };
      lastAltKey?: boolean;
    }
  | {
      kind: "resize";
      pointerId: number;
      nodeId: string;
      handle: SnapHandle;
      startClientX: number;
      startClientY: number;
      startWorld: { x: number; y: number };
      initialRect: Rect;
      moved: boolean;
      lastWorld?: { x: number; y: number };
      lastShiftKey?: boolean;
      lastAltKey?: boolean;
    }
  | {
      kind: "marquee";
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startWorld: { x: number; y: number };
      moved: boolean;
    };

interface SceneState {
  scene: RendererScene;
  wire: string;
  pageId: string;
  pixelPreviewScale: PixelPreviewScale;
  worldWidth: number;
  worldHeight: number;
}

export interface CanvasActions {
  zoomIn: () => void;
  zoomOut: () => void;
  fitPage: () => void;
  fitSelection: () => void;
  deleteSelection: () => void;
  focus: () => void;
}

export interface CanvasViewportProps {
  document: Document;
  pageId: string;
  tool: CanvasTool;
  onToolChange: (tool: CanvasTool) => void;
  selection: readonly string[];
  onSelectionChange: (ids: string[]) => void;
  onCommand: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  onStatus?: (message: string) => void;
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>;
  initialCamera?: Camera;
  bindCommands?: (actions: CanvasActions | null) => void;
  onSceneChange?: (nodes: readonly SceneBox[] | null) => void;
  previewWidth?: number;
  onPreviewWidthChange?: (width: number) => void;
  /** SHA-256 -> data URL for project assets. Used to paint image layers over the renderer pass. */
  assetUrls?: Readonly<Record<string, string>>;
  /** True while the project asset list is still loading; suppresses missing-asset placeholders. */
  assetsLoading?: boolean;
  /** Save/validate a replacement image for a missing asset layer and update its asset_ref. */
  onReattachAsset?: (
    nodeId: string,
    file: File,
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

function roundCoord(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function handlePointsForRect(rect: Rect): Array<{ handle: SnapHandle; x: number; y: number }> {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  return [
    { handle: "nw", x: rect.x, y: rect.y },
    { handle: "n", x: cx, y: rect.y },
    { handle: "ne", x: right, y: rect.y },
    { handle: "e", x: right, y: cy },
    { handle: "se", x: right, y: bottom },
    { handle: "s", x: cx, y: bottom },
    { handle: "sw", x: rect.x, y: bottom },
    { handle: "w", x: rect.x, y: cy },
  ];
}

function computeResizedRect(
  initial: Rect,
  handle: SnapHandle,
  dx: number,
  dy: number,
  preserveAspect: boolean,
): Rect {
  let left = initial.x;
  let top = initial.y;
  let right = initial.x + initial.width;
  let bottom = initial.y + initial.height;

  if (handle.includes("w")) left = Math.min(right - 1, initial.x + dx);
  if (handle.includes("e")) right = Math.max(left + 1, initial.x + initial.width + dx);
  if (handle.includes("n")) top = Math.min(bottom - 1, initial.y + dy);
  if (handle.includes("s")) bottom = Math.max(top + 1, initial.y + initial.height + dy);

  let width = right - left;
  let height = bottom - top;

  if (preserveAspect && (handle === "nw" || handle === "ne" || handle === "se" || handle === "sw")) {
    const aspect = initial.width / Math.max(1, initial.height);
    if (width / Math.max(1, height) > aspect) {
      height = Math.max(1, width / aspect);
    } else {
      width = Math.max(1, height * aspect);
    }
    if (handle.includes("w")) left = right - width;
    if (handle.includes("n")) top = bottom - height;
  }

  return {
    x: roundCoord(left),
    y: roundCoord(top),
    width: roundCoord(Math.max(1, width)),
    height: roundCoord(Math.max(1, height)),
  };
}

export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  document,
  pageId,
  tool,
  onToolChange,
  selection,
  onSelectionChange,
  onCommand,
  onPreview,
  onStatus,
  loadRenderer = loadCanvasRenderer,
  initialCamera,
  bindCommands,
  onSceneChange,
  previewWidth,
  onPreviewWidthChange,
  assetUrls = EMPTY_ASSET_URLS,
  assetsLoading = false,
  onReattachAsset,
}) => {
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;
  const viewRef = React.useRef<HTMLDivElement>(null);
  const bitmapRef = React.useRef<HTMLCanvasElement>(null);
  const reattachInputRef = React.useRef<HTMLInputElement>(null);
  const reattachNodeIdRef = React.useRef<string | null>(null);
  const userMovedRef = React.useRef(false);
  const spaceRef = React.useRef(false);
  const panRef = React.useRef<{ pointerId: number; x: number; y: number; camera: Camera } | null>(null);
  const draftRef = React.useRef<Draft | null>(null);
  const gestureRef = React.useRef<PointerGesture | null>(null);
  const viewSizeRef = React.useRef({ width: 640, height: 400 });
  // PF11: coalesce pointer-move preview updates to the latest position per frame.
  const frameQueueRef = React.useRef<PointerFrameQueue | null>(null);
  if (frameQueueRef.current === null) {
    frameQueueRef.current = new PointerFrameQueue();
  }
  const frameQueue = frameQueueRef.current;

  const [camera, setCamera] = React.useState<Camera>(initialCamera ?? { x: 0, y: 0, zoom: 1 });
  const responsivePreviewWidths = [320, 390, 768, 1440];
  const isResponsivePreviewWidth = (w: number) => responsivePreviewWidths.includes(w);
  const toPreviewSize = (width: number) => ({ width, height: Math.round(width * 9 / 16) });
  // Parent (Design) owns the requested preview width. The canvas mirrors it into local state
  // so keyboard shortcuts can switch widths without mutating the document model, and the UI
  // buttons stay in sync with the active width.
  const [effectivePreviewWidth, setEffectivePreviewWidth] = React.useState(
    previewWidth !== undefined && isResponsivePreviewWidth(previewWidth) ? previewWidth : 1440
  );
  React.useEffect(() => {
    const next =
      previewWidth !== undefined && isResponsivePreviewWidth(previewWidth) ? previewWidth : 1440;
    setEffectivePreviewWidth((current) => (current === next ? current : next));
  }, [previewWidth]);
  // viewSize is the real interaction area (actual viewport). It is intentionally separated
  // from the preview width handed to the renderer.
  const [viewSize, setViewSize] = React.useState({ width: 0, height: 0 });
  const [spaceDown, setSpaceDown] = React.useState(false);
  const [snapEnabled, setSnapEnabled] = React.useState(true);
  const snapEnabledRef = React.useRef(true);
  const [pixelSnapEnabled, setPixelSnapEnabled] = React.useState(false);
  const pixelSnapEnabledRef = React.useRef(false);
  const [draft, setDraftState] = React.useState<Draft | null>(null);
  const [marquee, setMarquee] = React.useState<Draft | null>(null);
  const [marqueeMode, setMarqueeMode] = React.useState<MarqueeMode>("intersect");
  const [hitStack, setHitStack] = React.useState<DeepHit[]>([]);
  const duplicateMemoryRef = React.useRef<DuplicateMemory | null>(null);
  const previousSelectionRef = React.useRef<string[]>([]);
  const [dragPreview, setDragPreview] = React.useState<{ nodeId: string; rect: Rect } | null>(null);
  const [snapGuides, setSnapGuides] = React.useState<SnapGuide[]>([]);
  const [status, setStatus] = React.useState("Commands go through the document command service. This canvas does not save.");
  const [rendererError, setRendererError] = React.useState<string | null>(null);
  const [sceneError, setSceneError] = React.useState<string | null>(null);
  const [renderer, setRenderer] = React.useState<RustRenderer | null>(null);
  const [sceneState, setSceneState] = React.useState<SceneState | null>(null);
  const [pixelPreviewScale, setPixelPreviewScale] = React.useState<PixelPreviewScale>("off");
  const [outlineMode, setOutlineMode] = React.useState(false);
  const [inlineEditNodeId, setInlineEditNodeId] = React.useState<string | null>(null);
  const inlineEditNodeIdRef = React.useRef<string | null>(null);
  const statusId = React.useId();
  const fitSelectionReasonId = React.useId();
  const fitSelectionDisabled = selection.length === 0;
  const fitSelectionDisabledReason = fitSelectionDisabled
    ? "Select at least one layer to fit the selection."
    : undefined;

  const wire = React.useMemo(() => toJson(document), [document]);
  const surface = React.useMemo(() => (page ? surfaceForPage(page) : null), [page]);
  // The canonical document stays intact. The renderer receives a derived view with only the
  // active page (and without editor-only section/guide metadata) because the Rust projection
  // paints roots from every page it receives.
  const renderDocument = React.useMemo(() => {
    if (!page) return document;
    const hasEditorPageMeta = Boolean(page.sections);
    const hasNodeGuideMeta = page.nodes.some(
      (n) => n.layout_grids !== undefined || n.baseline_grid !== undefined,
    );
    if (document.manifest.pages.length <= 1 && !hasEditorPageMeta && !hasNodeGuideMeta) {
      return document;
    }
    const cleanNodes = hasNodeGuideMeta
      ? page.nodes.map((node) => {
          if (node.layout_grids === undefined && node.baseline_grid === undefined) return node;
          const { layout_grids: _lg, baseline_grid: _bg, ...rest } = node;
          return rest;
        })
      : page.nodes;
    const cleanPage = hasEditorPageMeta
      ? (({ sections: _s, ...rest }) => ({ ...rest, nodes: cleanNodes }))(page)
      : { ...page, nodes: cleanNodes };
    return {
      ...document,
      manifest: { ...document.manifest, pages: [cleanPage] },
    };
  }, [document, page]);
  // Guard against stale bounds/rasters: invalidate immediately when wire, page, or pixel preview scale changes.
  const activeScene =
    sceneState &&
    isPixelPreviewSceneValid(sceneState, { wire, pageId, pixelPreviewScale })
      ? sceneState.scene
      : null;
  const imageLayers = React.useMemo(
    () => (page && activeScene ? collectImageLayers(page, activeScene.nodes) : []),
    [activeScene, page],
  );
  const missingImageLayers = React.useMemo(
    () =>
      assetsLoading
        ? []
        : imageLayers.filter((layer) => !assetUrls[layer.sha256]),
    [assetUrls, assetsLoading, imageLayers],
  );
  // Image layers are projected by Rust but marked unpainted (UNSUPPORTED_ASSET).
  // Expose visible image boxes to hit-selection so they behave like normal layers.
  // In Outline mode, every non-hidden node acts as a hittable wireframe outline while
  // hidden layers stay strictly invisible and non-selectable.
  const hitSceneNodes = React.useMemo(() => {
    if (!activeScene) return [];
    if (outlineMode && page) {
      return buildOutlineSceneNodes(page, activeScene.nodes);
    }
    if (imageLayers.length === 0) return activeScene.nodes;
    const imageIds = new Set(imageLayers.map((layer) => layer.nodeId));
    return activeScene.nodes.map((node) =>
      imageIds.has(node.id) ? { ...node, painted: true } : node,
    );
  }, [activeScene, imageLayers, outlineMode, page]);
  const outlineShapes = React.useMemo(
    () => (outlineMode && page ? collectOutlineShapes(page, activeScene?.nodes ?? null) : []),
    [activeScene, outlineMode, page],
  );

  React.useEffect(() => {
    onSceneChange?.(activeScene?.nodes ?? null);
  }, [activeScene, onSceneChange]);

  const report = React.useCallback(
    (message: string) => {
      setStatus(message);
      onStatus?.(message);
    },
    [onStatus],
  );

  const setDraft = React.useCallback((next: Draft | null) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);

  const cancelInteractions = React.useCallback(() => {
    frameQueue.cancel();
    panRef.current = null;
    gestureRef.current = null;
    setDraft(null);
    setMarquee(null);
    setHitStack([]);
    setDragPreview(null);
    setSnapGuides([]);
  }, [frameQueue, setDraft]);

  React.useEffect(() => () => frameQueue.cancel(), [frameQueue]);

  const closeInlineEditor = React.useCallback((focusCanvas: boolean) => {
    inlineEditNodeIdRef.current = null;
    setInlineEditNodeId(null);
    if (focusCanvas) viewRef.current?.focus();
  }, []);

  const openInlineEditor = React.useCallback(
    (nodeId: string) => {
      if (!page) return;
      const node = page.nodes.find((item) => item.id.value === nodeId);
      if (!node) return;
      if (node.kind !== "text") {
        report("Only text layers can be edited inline.");
        return;
      }
      const block = selectionBlock(page, nodeId);
      if (!block.ok) {
        report(describeSelectionBlock(page, nodeId, block.reason));
        return;
      }
      cancelInteractions();
      inlineEditNodeIdRef.current = nodeId;
      setInlineEditNodeId(nodeId);
      onSelectionChange([nodeId]);
      report(`Editing ${node.name}. Press Escape to cancel or Control+Enter to commit.`);
    },
    [cancelInteractions, onSelectionChange, page, report],
  );

  const cancelInlineEdit = React.useCallback(() => {
    const id = inlineEditNodeIdRef.current;
    if (!id) return;
    const node = page?.nodes.find((item) => item.id.value === id);
    closeInlineEditor(true);
    report(node ? `Cancelled editing ${node.name}.` : "Cancelled text editing.");
  }, [closeInlineEditor, page, report]);

  const commitInlineText = React.useCallback(
    (nodeId: string, characters: string): boolean => {
      if (!page || inlineEditNodeIdRef.current !== nodeId) return false;
      const node = page.nodes.find((item) => item.id.value === nodeId);
      if (!node || node.kind !== "text") {
        report("The text layer is no longer on the active page.");
        closeInlineEditor(true);
        return false;
      }
      const block = selectionBlock(page, nodeId);
      if (!block.ok) {
        report(describeSelectionBlock(page, nodeId, block.reason));
        return false;
      }
      const committed = node.text?.characters ?? "";
      if (characters === committed) {
        closeInlineEditor(true);
        report(`No text changes for ${node.name}.`);
        return true;
      }
      const textBody: TextBody = {
        ...(node.text ?? {}),
        characters,
        font_size: node.text?.font_size ?? DEFAULT_TEXT_FONT_SIZE,
        font_id:
          node.text?.font_id && node.text.font_id.length > 0 ? node.text.font_id : PINNED_FONT_ID,
      };
      const built = updateNodeCommand({
        document,
        pageId,
        id: nodeId,
        patch: { text: textBody },
      });
      if (!built.ok) {
        report(built.message);
        return false;
      }
      if (built.batch.operations.length === 0) {
        closeInlineEditor(true);
        return true;
      }
      if (onPreview) {
        const preview = onPreview(built.batch);
        if (!preview.ok) {
          report(preview.error.message);
          return false;
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message);
        return false;
      }
      closeInlineEditor(true);
      report(`Updated text for ${node.name} at revision ${applied.value.revision}.`);
      return true;
    },
    [closeInlineEditor, document, onCommand, onPreview, page, pageId, report],
  );

  const getLiveViewSize = React.useCallback(() => {
    const view = viewRef.current;
    if (view) {
      const rect = view.getBoundingClientRect();
      const width = rect.width || view.clientWidth;
      const height = rect.height || view.clientHeight;
      if (width >= 2 && height >= 2) {
        return { width, height };
      }
    }
    return viewSize.width >= 2 && viewSize.height >= 2 ? viewSize : viewSizeRef.current;
  }, [viewSize]);

  React.useEffect(() => {
    userMovedRef.current = false;
    cancelInteractions();
    inlineEditNodeIdRef.current = null;
    setInlineEditNodeId(null);
  }, [pageId, cancelInteractions]);

  React.useEffect(() => {
    if (!inlineEditNodeId) return;
    const node = page?.nodes.find((item) => item.id.value === inlineEditNodeId);
    if (!node || node.kind !== "text") {
      inlineEditNodeIdRef.current = null;
      setInlineEditNodeId(null);
    }
  }, [inlineEditNodeId, page]);

  const hasCanvasSurface = Boolean(page && surface);

  React.useLayoutEffect(() => {
    if (!hasCanvasSurface) return;
    const view = viewRef.current;
    if (!view) return;
    const read = () => {
      const rect = view.getBoundingClientRect();
      const width = rect.width || view.clientWidth;
      const height = rect.height || view.clientHeight;
      const next = width >= 2 && height >= 2 ? { width, height } : { width: 640, height: 400 };
      viewSizeRef.current = next;
      setViewSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    read();
    window.addEventListener("resize", read);
    if (typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(view);
    return () => {
      window.removeEventListener("resize", read);
      observer.disconnect();
    };
  }, [hasCanvasSurface]);

  React.useEffect(() => {
    const up = (event: KeyboardEvent) => {
      if (event.key !== " ") return;
      spaceRef.current = false;
      setSpaceDown(false);
    };
    window.addEventListener("keyup", up);
    return () => window.removeEventListener("keyup", up);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    let active: RustRenderer | null = null;
    const controller = new AbortController();
    setRenderer(null);
    setRendererError(null);
    loadRenderer(controller.signal).then(
      (opened) => {
        if (cancelled) {
          opened.dispose();
          return;
        }
        active = opened;
        setRenderer(opened);
      },
      (error: unknown) => {
        if (cancelled) return;
        setRendererError(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      cancelled = true;
      controller.abort();
      active?.dispose();
    };
  }, [loadRenderer]);

  React.useLayoutEffect(() => {
    if (!renderer || !page || !surface) {
      setSceneState(null);
      return;
    }
    if (page.ordered_root_ids.length === 0) {
      setSceneState(null);
      setSceneError(null);
      return;
    }
    if (!surface.ok) {
      setSceneState(null);
      setSceneError(surface.error);
      return;
    }
    try {
      // Non-invasive preview: the document is never mutated. Only the width/height handed to
      // the renderer changes when a responsive preview width (320/390/768) is active; the
      // interaction surface (viewSize) stays the real viewport and desktop (1440) keeps using
      // the actual surface for backward compatibility.
      const renderSize = isResponsivePreviewWidth(effectivePreviewWidth)
        ? toPreviewSize(effectivePreviewWidth)
        : { width: surface.width, height: surface.height };
      const rasterTarget = targetRasterSize(renderSize, pixelPreviewScale);
      if (!rasterTarget.ok) {
        setSceneState(null);
        setSceneError(rasterTarget.error);
        return;
      }
      const previewDoc = buildPixelPreviewDocument(renderDocument, rasterTarget.rasterScale);
      const rawProjected = renderer.projectShapes(previewDoc, rasterTarget.width, rasterTarget.height);
      const projected: RendererScene =
        rasterTarget.rasterScale === 1
          ? rawProjected
          : {
              ...rawProjected,
              nodes: normalizeSceneBoxesFromRaster(rawProjected.nodes, rasterTarget.rasterScale),
            };
      if (toJson(document) !== wire) {
        setSceneState(null);
        setSceneError("The document changed while the renderer was reading it.");
        return;
      }
      setSceneState((current) =>
        current &&
        current.wire === wire &&
        current.pageId === pageId &&
        current.pixelPreviewScale === pixelPreviewScale &&
        current.worldWidth === renderSize.width &&
        current.worldHeight === renderSize.height &&
        current.scene.layoutContentHash === projected.layoutContentHash &&
        current.scene.revision === projected.revision &&
        current.scene.width === projected.width &&
        current.scene.height === projected.height
          ? current
          : {
              scene: projected,
              wire,
              pageId,
              pixelPreviewScale,
              worldWidth: renderSize.width,
              worldHeight: renderSize.height,
            },
      );
      setSceneError(null);
    } catch (error) {
      setSceneState(null);
      setSceneError(error instanceof Error ? error.message : String(error));
    }
  }, [
    renderer,
    document,
    page,
    pageId,
    surface,
    wire,
    effectivePreviewWidth,
    renderDocument,
    pixelPreviewScale,
  ]);

  const assetUrlsRef = React.useRef(assetUrls);
  assetUrlsRef.current = assetUrls;
  React.useEffect(() => {
    return () => {
      releaseAssetImages(Object.values(assetUrlsRef.current));
    };
  }, []);

  React.useLayoutEffect(() => {
    const canvas = bitmapRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!activeScene) {
      if (context) {
        context.clearRect(0, 0, Math.max(1, canvas.width), Math.max(1, canvas.height));
      }
      return;
    }
    if (!context) {
      setSceneError("2D canvas is unavailable in this browser.");
      return;
    }
    if (activeScene.rgba.byteLength !== activeScene.width * activeScene.height * 4) {
      setSceneError("Renderer RGBA size does not match the surface.");
      return;
    }
    canvas.width = activeScene.width;
    canvas.height = activeScene.height;
    const image = context.createImageData(activeScene.width, activeScene.height);
    image.data.set(activeScene.rgba);
    context.putImageData(image, 0, 0);
    let cancelled = false;
    void drawImageLayers(context, imageLayers, assetUrls, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [activeScene, assetUrls, imageLayers]);

  React.useEffect(() => {
    if (initialCamera || userMovedRef.current || !page) return;
    if (viewSize.width < 2 || viewSize.height < 2) return;
    setCamera(fitBounds(viewSize, boundsForPage(page, activeScene?.nodes ?? null), 24));
  }, [initialCamera, page, activeScene, viewSize]);

  React.useEffect(() => {
    if (!hasCanvasSurface) return;
    const view = viewRef.current;
    if (!view) return;
    const onWheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-inline-editor]")) {
        return;
      }
      event.preventDefault();
      if (!Number.isFinite(event.deltaX) || !Number.isFinite(event.deltaY)) return;
      userMovedRef.current = true;
      const rect = view.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const liveHeight = rect.height >= 2 ? rect.height : viewSizeRef.current.height;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? liveHeight : 1;
      if (event.ctrlKey || event.metaKey) {
        const dy = event.deltaY * unit;
        if (dy === 0) return;
        const clampedDy = Math.max(-240, Math.min(240, dy));
        const factor = Math.exp(-clampedDy * 0.0025);
        setCamera((current) => zoomAtPoint(current, sx, sy, current.zoom * factor));
      } else {
        const rawDx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
        const rawDy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
        if (rawDx === 0 && rawDy === 0) return;
        setCamera((current) => panBy(current, -rawDx * unit, -rawDy * unit));
      }
    };
    view.addEventListener("wheel", onWheel, { passive: false });
    return () => view.removeEventListener("wheel", onWheel);
  }, [hasCanvasSurface]);

  React.useEffect(() => {
    cancelInteractions();
  }, [tool, cancelInteractions]);

  const pointFromEvent = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return screenToWorld(camera, event.clientX - rect.left, event.clientY - rect.top);
    },
    [camera],
  );

  const commitCreatedNode = React.useCallback(
    (kind: "frame" | "rect" | "ellipse" | "text", geometry: Rect) => {
      if (!page) return;
      let built: NodeCommand;
      let label: string;
      if (kind === "frame") {
        built = createFrameCommand({ document, pageId, name: nextFrameName(page), geometry });
        label = "frame";
      } else if (kind === "rect") {
        built = createRectCommand({ document, pageId, name: nextRectName(page), geometry });
        label = "rectangle";
      } else if (kind === "ellipse") {
        built = createEllipseCommand({ document, pageId, name: nextEllipseName(page), geometry });
        label = "ellipse";
      } else {
        built = createTextCommand({ document, pageId, name: nextTextName(page), geometry });
        label = "text";
      }
      if (!built.ok) {
        report(built.message);
        return;
      }
      const batch: CanvasBatch = {
        ...built.batch,
        idempotency_key: `create-${kind}:${built.nodeId}`,
      };
      if (onPreview) {
        const preview = onPreview(batch);
        if (!preview.ok) {
          report(preview.error.message);
          return;
        }
      }
      const applied = onCommand(batch);
      if (!applied.ok) {
        report(applied.error.message);
        return;
      }
      onSelectionChange([built.nodeId]);
      report(`Created ${label} at revision ${applied.value.revision}.`);
    },
    [document, onCommand, onPreview, onSelectionChange, page, pageId, report],
  );

  const commitGeometryUpdate = React.useCallback(
    (nodeId: string, worldRect: Rect, actionLabel: string) => {
      if (!page) return;
      const node = page.nodes.find((item) => item.id.value === nodeId);
      if (!node) return;
      const { rect: localRect } = worldToLocalRect(page, activeScene?.nodes ?? null, nodeId, worldRect);
      if (
        localRect.x === node.geometry.x &&
        localRect.y === node.geometry.y &&
        localRect.width === node.geometry.width &&
        localRect.height === node.geometry.height
      ) {
        return;
      }
      const built = updateNodeCommand({
        document,
        pageId,
        id: nodeId,
        patch: {
          geometry: {
            ...node.geometry,
            x: localRect.x,
            y: localRect.y,
            width: localRect.width,
            height: localRect.height,
          },
        },
      });
      if (!built.ok) {
        report(built.message);
        return;
      }
      if (built.batch.operations.length === 0) return;
      if (onPreview) {
        const preview = onPreview(built.batch);
        if (!preview.ok) {
          report(preview.error.message);
          return;
        }
      }
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message);
        return;
      }
      report(`${actionLabel} ${node.name} at revision ${applied.value.revision}.`);
    },
    [activeScene, document, onCommand, onPreview, page, pageId, report],
  );

  const duplicateSelection = React.useCallback(() => {
    if (!page || selection.length === 0) return;
    const built = duplicateSelectionCommand({
      document,
      pageId,
      selection,
      memory: duplicateMemoryRef.current,
    });
    if (!built.ok) {
      report(built.message);
      return;
    }
    if (onPreview) {
      const preview = onPreview(built.batch);
      if (!preview.ok) {
        report(preview.error.message);
        return;
      }
    }
    const applied = onCommand(built.batch);
    if (!applied.ok) {
      report(applied.error.message);
      return;
    }
    duplicateMemoryRef.current = {
      revision: applied.value.revision,
      selectionIds: [...built.newIds],
      offset: { ...built.offset },
    };
    onSelectionChange(built.newIds);
    report(
      `Duplicated ${built.newIds.length} layer(s) by ${built.offset.x},${built.offset.y} at revision ${applied.value.revision}.`,
    );
  }, [document, onCommand, onPreview, onSelectionChange, page, pageId, report, selection]);

  if (!page || !surface) {
    return <p role="alert">Page {pageId} is not in this document. Nothing was saved.</p>;
  }

  const panning = tool === "hand" || spaceDown;
  const viewClass = [
    "lh-canvas-view",
    panning ? "lh-canvas-view--hand" : "",
    tool === "frame" && !panning ? "lh-canvas-view--frame" : "",
    tool === "rect" && !panning ? "lh-canvas-view--rect" : "",
    tool === "ellipse" && !panning ? "lh-canvas-view--ellipse" : "",
    tool === "text" && !panning ? "lh-canvas-view--text" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const boxForNode = (id: string): Rect | null => {
    if (dragPreview && dragPreview.nodeId === id) {
      return dragPreview.rect;
    }
    const sceneNode = activeScene?.nodes.find((node) => node.id === id);
    const geometry = page.nodes.find((node) => node.id.value === id)?.geometry;
    const source = sceneNode ?? geometry;
    if (!source) return null;
    return { x: source.x, y: source.y, width: source.width, height: source.height };
  };

  const selectionBoxes: Array<{ id: string; rect: Rect; interactive: boolean }> = [];
  for (const id of selection) {
    const rect = boxForNode(id);
    if (!rect) continue;
    const interactive =
      tool === "select" && selection.length === 1 && selectionBlock(page, id).ok;
    selectionBoxes.push({ id, rect, interactive });
  }

  const inlineNode =
    inlineEditNodeId && page
      ? page.nodes.find((item) => item.id.value === inlineEditNodeId) ?? null
      : null;
  const inlineRect = inlineNode ? boxForNode(inlineNode.id.value) : null;

  const draftRect = draft ? normalizeRect(draft.x0, draft.y0, draft.x1, draft.y1) : null;
  const marqueeRect = marquee ? normalizeRect(marquee.x0, marquee.y0, marquee.x1, marquee.y1) : null;

  const findHandleHit = (world: { x: number; y: number }, target: EventTarget | null): { nodeId: string; handle: SnapHandle; rect: Rect } | null => {
    if (tool !== "select" || selection.length !== 1) return null;
    const nodeId = selection[0]!;
    if (!selectionBlock(page, nodeId).ok) return null;
    const rect = boxForNode(nodeId);
    if (!rect) return null;
    const targetEl = target instanceof HTMLElement ? target.closest<HTMLElement>("[data-handle]") : null;
    const attrHandle = targetEl?.dataset.handle as SnapHandle | undefined;
    if (attrHandle && HANDLES.includes(attrHandle)) {
      return { nodeId, handle: attrHandle, rect };
    }
    const hitRadius = HANDLE_HIT_RADIUS_PX / Math.max(camera.zoom, 0.01);
    for (const pt of handlePointsForRect(rect)) {
      if (Math.hypot(world.x - pt.x, world.y - pt.y) <= hitRadius) {
        return { nodeId, handle: pt.handle, rect };
      }
    }
    return null;
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("[data-inline-editor]")) return;
    if (inlineEditNodeIdRef.current) {
      cancelInlineEdit();
      return;
    }
    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (panning || spaceRef.current) {
      panRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, camera };
      return;
    }
    const world = pointFromEvent(event);
    if (tool === "frame" || tool === "rect" || tool === "ellipse" || tool === "text") {
      const targets = snapEnabledRef.current ? collectSnapTargets(page, activeScene?.nodes ?? null) : [];
      const snapped = snapPoint(world, targets, camera.zoom, {
        disabled: event.altKey,
        pixelSnap: pixelSnapEnabledRef.current,
      });
      setDraft({ x0: snapped.x, y0: snapped.y, x1: snapped.x, y1: snapped.y });
      return;
    }

    if (!activeScene) {
      if (!event.shiftKey) onSelectionChange([]);
      report(sceneError ?? rendererError ?? "Renderer scene is unavailable. Use the layer tree to select.");
      return;
    }

    const hitNodes = outlineMode ? hitSceneNodes : activeScene.nodes;
    const stack = deepHitStack(page, hitNodes, world.x, world.y);
    setHitStack(stack);
    if (event.altKey || event.detail >= 2) {
      const current = selection.length === 1 ? selection[0]! : null;
      const groupHit = current
        ? enterGroupHit(page, hitNodes, world.x, world.y, current)
        : null;
      const deepHit = groupHit ?? nextDeepHit(stack, selection);
      if (deepHit) {
        onSelectionChange([deepHit.id]);
        report(`Deep selected ${deepHit.name} (${deepHit.kind}).`);
        return;
      }
      const blocked = stack.find((hit) => !hit.selectable);
      if (blocked?.blockedReason) report(describeSelectionBlock(page, blocked.id, blocked.blockedReason));
      else report("No deeper layer under cursor.");
      return;
    }

    const handleHit = findHandleHit(world, event.target);
    if (handleHit) {
      gestureRef.current = {
        kind: "resize",
        pointerId: event.pointerId,
        nodeId: handleHit.nodeId,
        handle: handleHit.handle,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startWorld: world,
        initialRect: handleHit.rect,
        moved: false,
      };
      return;
    }

    const strokeHit = outlineMode
      ? pickOutlineStrokeHit(page, activeScene.nodes, world.x, world.y, camera.zoom)
      : null;
    const hit = strokeHit
      ? { id: strokeHit.id, blockedId: null, reason: null }
      : topmostSelectable(page, hitSceneNodes, world.x, world.y);
    if (hit.id) {
      const nextSelection = event.shiftKey ? toggleSelection(selection, hit.id) : [hit.id];
      onSelectionChange(nextSelection);
      const node = page.nodes.find((item) => item.id.value === hit.id);
      const name = node?.name ?? hit.id;
      const skipped =
        hit.blockedId && hit.reason
          ? ` Skipped ${describeSelectionBlock(page, hit.blockedId, hit.reason)}`
          : "";
      report(`Selected ${name}.${skipped}`);

      if (!event.shiftKey && selectionBlock(page, hit.id).ok) {
        const hitBox = boxForNode(hit.id);
        if (hitBox) {
          const { autoLayoutParent } = worldToLocalRect(page, activeScene.nodes, hit.id, hitBox);
          gestureRef.current = {
            kind: "move",
            pointerId: event.pointerId,
            nodeId: hit.id,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startWorld: world,
            initialRect: hitBox,
            moved: false,
            blockedReason: autoLayoutParent
              ? `${name} is positioned by its parent ${autoLayoutParent} layout.`
              : null,
          };
        }
      }
      return;
    }

    if (!event.shiftKey) {
      previousSelectionRef.current = [...selection];
      onSelectionChange([]);
      gestureRef.current = {
        kind: "marquee",
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startWorld: world,
        moved: false,
      };
    }
    if (hit.blockedId && hit.reason) {
      report(describeSelectionBlock(page, hit.blockedId, hit.reason));
    }
  };

  const computeGestureSnap = (
    gesture: PointerGesture,
    world: { x: number; y: number },
    opts: { shiftKey: boolean; altKey: boolean; magneticSnap: boolean; pixelSnap: boolean },
  ) => {
    if (gesture.kind === "move") {
      const dx = world.x - gesture.startWorld.x;
      const dy = world.y - gesture.startWorld.y;
      const candidate: Rect = {
        x: roundCoord(gesture.initialRect.x + dx),
        y: roundCoord(gesture.initialRect.y + dy),
        width: gesture.initialRect.width,
        height: gesture.initialRect.height,
      };
      const targets = opts.magneticSnap
        ? collectSnapTargets(page, activeScene?.nodes ?? null, [gesture.nodeId])
        : [];
      return snapMoveRect(candidate, targets, camera.zoom, {
        disabled: opts.altKey,
        pixelSnap: opts.pixelSnap,
      });
    }
    if (gesture.kind === "resize") {
      const dx = world.x - gesture.startWorld.x;
      const dy = world.y - gesture.startWorld.y;
      const candidate = computeResizedRect(
        gesture.initialRect,
        gesture.handle,
        dx,
        dy,
        opts.shiftKey,
      );
      const targets = opts.magneticSnap
        ? collectSnapTargets(page, activeScene?.nodes ?? null, [gesture.nodeId])
        : [];
      return snapResizeRect(candidate, gesture.handle, targets, camera.zoom, {
        disabled: opts.altKey,
        pixelSnap: opts.pixelSnap,
      });
    }
    return null;
  };

  const refreshActiveGesturePreview = (magneticSnap: boolean, pixelSnap: boolean) => {
    const gesture = gestureRef.current;
    if (!gesture || !gesture.moved || gesture.kind === "marquee") return;
    if (gesture.kind === "move" && gesture.blockedReason) return;
    const world = gesture.lastWorld ?? gesture.startWorld;
    const snapped = computeGestureSnap(gesture, world, {
      shiftKey: gesture.kind === "resize" ? Boolean(gesture.lastShiftKey) : false,
      altKey: Boolean(gesture.lastAltKey),
      magneticSnap,
      pixelSnap,
    });
    if (!snapped) return;
    setDragPreview({ nodeId: gesture.nodeId, rect: snapped.rect });
    setSnapGuides(snapped.guides);
  };

  const toggleMagneticSnap = () => {
    const next = !snapEnabledRef.current;
    snapEnabledRef.current = next;
    setSnapEnabled(next);
    refreshActiveGesturePreview(next, pixelSnapEnabledRef.current);
  };

  const togglePixelSnap = () => {
    const next = !pixelSnapEnabledRef.current;
    pixelSnapEnabledRef.current = next;
    setPixelSnapEnabled(next);
    refreshActiveGesturePreview(snapEnabledRef.current, next);
    report(next ? "Pixel snap enabled." : "Pixel snap disabled.");
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      userMovedRef.current = true;
      const dx = event.clientX - pan.x;
      const dy = event.clientY - pan.y;
      frameQueue.push(() => setCamera(panBy(pan.camera, dx, dy)));
      return;
    }

    const world = pointFromEvent(event);

    if (draftRef.current) {
      const targets = snapEnabledRef.current ? collectSnapTargets(page, activeScene?.nodes ?? null) : [];
      const snapped = snapPoint(world, targets, camera.zoom, {
        disabled: event.altKey,
        pixelSnap: pixelSnapEnabledRef.current,
      });
      setSnapGuides(snapped.guides);
      setDraft({ ...draftRef.current, x1: snapped.x, y1: snapped.y });
      return;
    }

    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const dist = Math.hypot(event.clientX - gesture.startClientX, event.clientY - gesture.startClientY);
    if (!gesture.moved && dist < DRAG_THRESHOLD_PX) return;

    if (gesture.kind === "move") {
      if (gesture.blockedReason) {
        gesture.moved = true;
        report(gesture.blockedReason);
        return;
      }
      gesture.moved = true;
      gesture.lastWorld = world;
      gesture.lastAltKey = event.altKey;
      const snapped = computeGestureSnap(gesture, world, {
        shiftKey: false,
        altKey: event.altKey,
        magneticSnap: snapEnabledRef.current,
        pixelSnap: pixelSnapEnabledRef.current,
      })!;
      const nodeId = gesture.nodeId;
      const previewRect = snapped.rect;
      const guides = snapped.guides;
      frameQueue.push(() => {
        setDragPreview({ nodeId, rect: previewRect });
        setSnapGuides(guides);
      });
      return;
    }

    if (gesture.kind === "resize") {
      gesture.moved = true;
      gesture.lastWorld = world;
      gesture.lastShiftKey = event.shiftKey;
      gesture.lastAltKey = event.altKey;
      const snapped = computeGestureSnap(gesture, world, {
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        magneticSnap: snapEnabledRef.current,
        pixelSnap: pixelSnapEnabledRef.current,
      })!;
      const nodeId = gesture.nodeId;
      const previewRect = snapped.rect;
      const guides = snapped.guides;
      frameQueue.push(() => {
        setDragPreview({ nodeId, rect: previewRect });
        setSnapGuides(guides);
      });
      return;
    }

    if (gesture.kind === "marquee") {
      gesture.moved = true;
      const next = {
        x0: gesture.startWorld.x,
        y0: gesture.startWorld.y,
        x1: world.x,
        y1: world.y,
      };
      frameQueue.push(() => setMarquee(next));
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    // PF11: apply the latest coalesced position before committing from the
    // exact release event, so a release before the next frame stays precise.
    frameQueue.flush();
    if (panRef.current?.pointerId === event.pointerId) {
      panRef.current = null;
      return;
    }

    const world = pointFromEvent(event);

    const currentDraft = draftRef.current;
    if (currentDraft) {
      setDraft(null);
      setSnapGuides([]);
      const targets = snapEnabledRef.current ? collectSnapTargets(page, activeScene?.nodes ?? null) : [];
      const snapped = snapPoint(world, targets, camera.zoom, {
        disabled: event.altKey,
        pixelSnap: pixelSnapEnabledRef.current,
      });
      const rect = normalizeRect(currentDraft.x0, currentDraft.y0, snapped.x, snapped.y);
      if (!rect) {
        if (tool === "text") {
          commitCreatedNode("text", {
            x: Math.round(currentDraft.x0),
            y: Math.round(currentDraft.y0),
            width: 160,
            height: 48,
          });
          return;
        }
        report("Drag is smaller than 1 CSS px. Nothing was committed.");
        return;
      }
      if (tool === "rect" || tool === "ellipse" || tool === "text" || tool === "frame") {
        commitCreatedNode(tool, rect);
      }
      return;
    }

    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    frameQueue.cancel();
    gestureRef.current = null;
    setDragPreview(null);
    setSnapGuides([]);
    setMarquee(null);

    if (!gesture.moved) return;

    if (gesture.kind === "move") {
      if (gesture.blockedReason) return;
      const snapped = computeGestureSnap(gesture, world, {
        shiftKey: false,
        altKey: event.altKey,
        magneticSnap: snapEnabledRef.current,
        pixelSnap: pixelSnapEnabledRef.current,
      })!;
      commitGeometryUpdate(gesture.nodeId, snapped.rect, "Moved");
      return;
    }

    if (gesture.kind === "resize") {
      const snapped = computeGestureSnap(gesture, world, {
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        magneticSnap: snapEnabledRef.current,
        pixelSnap: pixelSnapEnabledRef.current,
      })!;
      commitGeometryUpdate(gesture.nodeId, snapped.rect, "Resized");
      return;
    }

    if (gesture.kind === "marquee" && activeScene) {
      const rect = normalizeRect(gesture.startWorld.x, gesture.startWorld.y, world.x, world.y);
      if (!rect) return;
      const hits = marqueeSelectable(page, hitSceneNodes, rect, marqueeMode);
      onSelectionChange(hits);
      report(
        hits.length > 0
          ? `Selected ${hits.length} layers (${marqueeMode} mode).`
          : `Selection cleared (${marqueeMode} mode).`,
      );
    }
  };

  const deleteSelection = () => {
    if (!page || selection.length === 0) return;
    const targets = topmostIds(page, selection);
    if (targets.length === 0) return;
    const batch: CanvasBatch = {
      expected_revision: document.manifest.revision,
      operations: targets.map((id) => ({ kind: "DeleteNode", id: { value: id } })),
    };
    const applied = onCommand(batch);
    if (!applied.ok) {
      report(applied.error.message);
      return;
    }
    onSelectionChange([]);
    report(`Usunięto ${targets.length} warstw(ę/ów).`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (inlineEditNodeIdRef.current) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelInlineEdit();
      }
      return;
    }
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    ) {
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      spaceRef.current = true;
      setSpaceDown(true);
      return;
    }
    if (event.key === "Escape") {
      if (draftRef.current || gestureRef.current || panRef.current) {
        event.preventDefault();
        event.stopPropagation();
        const wasMarquee = gestureRef.current?.kind === "marquee";
        cancelInteractions();
        if (wasMarquee) {
          onSelectionChange([...previousSelectionRef.current]);
          report("Marquee cancelled. Selection restored.");
        } else {
          report("Preview cancelled.");
        }
      } else if (selection.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        const exited = exitSelectionToParent(page, selection);
        if (exited.exited) {
          onSelectionChange(exited.selection);
          report("Selected parent layer.");
        } else {
          onSelectionChange([]);
        }
      } else if (tool !== "select") {
        event.preventDefault();
        event.stopPropagation();
        onToolChange("select");
      }
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      deleteSelection();
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === "d"
    ) {
      event.preventDefault();
      event.stopPropagation();
      duplicateSelection();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "v") {
      event.stopPropagation();
      onToolChange("select");
    } else if (key === "f") {
      event.stopPropagation();
      onToolChange("frame");
    } else if (key === "r") {
      event.stopPropagation();
      onToolChange("rect");
    } else if (key === "o" && event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      toggleOutlineMode();
    } else if (key === "o") {
      event.stopPropagation();
      onToolChange("ellipse");
    } else if (key === "t") {
      event.stopPropagation();
      onToolChange("text");
    } else if (key === "h") {
      event.stopPropagation();
      onToolChange("hand");
    } else if (key === "p") {
      event.preventDefault();
      event.stopPropagation();
      togglePixelSnap();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      event.stopPropagation();
      const live = getLiveViewSize();
      userMovedRef.current = true;
      setCamera((current) => zoomAtPoint(current, live.width / 2, live.height / 2, current.zoom * 1.25));
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      event.stopPropagation();
      const live = getLiveViewSize();
      userMovedRef.current = true;
      setCamera((current) => zoomAtPoint(current, live.width / 2, live.height / 2, current.zoom / 1.25));
    } else if (event.key === "Enter" && !draftRef.current) {
      if (tool === "select" && selection.length === 1) {
        const selected = page.nodes.find((item) => item.id.value === selection[0]);
        if (selected?.kind === "text") {
          event.preventDefault();
          event.stopPropagation();
          openInlineEditor(selected.id.value);
          return;
        }
      }
      if (tool === "frame" || tool === "rect" || tool === "ellipse" || tool === "text") {
        event.preventDefault();
        event.stopPropagation();
        const bounds = boundsForPage(page, activeScene?.nodes ?? null);
        const origin =
          page.ordered_root_ids.length === 0
            ? { x: 24, y: 24 }
            : { x: Math.round(bounds.x + bounds.width + 24), y: Math.round(bounds.y) };
        const size =
          tool === "frame"
            ? { width: 160, height: 120 }
            : tool === "rect"
              ? { width: 120, height: 80 }
              : tool === "ellipse"
                ? { width: 96, height: 96 }
                : { width: 160, height: 48 };
        commitCreatedNode(tool, { ...origin, ...size });
      }
    } else if (
      (key === "arrowup" || key === "arrowdown" || key === "arrowleft" || key === "arrowright") &&
      selection.length === 1
    ) {
      event.preventDefault();
      event.stopPropagation();
      const id = selection[0]!;
      const block = selectionBlock(page, id);
      if (!block.ok) {
        report(describeSelectionBlock(page, id, block.reason));
        return;
      }
      const node = page.nodes.find((item) => item.id.value === id);
      if (!node) return;
      const step = event.shiftKey ? 10 : 1;
      const dx = key === "arrowright" ? step : key === "arrowleft" ? -step : 0;
      const dy = key === "arrowdown" ? step : key === "arrowup" ? -step : 0;
      const built = updateNodeCommand({
        document,
        pageId,
        id,
        patch: { geometry: { ...node.geometry, x: node.geometry.x + dx, y: node.geometry.y + dy } },
      });
      if (!built.ok) {
        report(built.message);
        return;
      }
      if (built.batch.operations.length === 0) return;
      const applied = onCommand(built.batch);
      if (!applied.ok) {
        report(applied.error.message);
        return;
      }
      report(`Przesunięto ${node.name} o ${dx},${dy}.`);
    } else if (key >= "1" && key <= "4") {
      event.preventDefault();
      event.stopPropagation();
      const widths: readonly number[] = [320, 390, 768, 1440];
      const next = widths[Number(key) - 1];
      setEffectivePreviewWidth(next);
      onPreviewWidthChange?.(next);
    }
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("[data-inline-editor]")) return;
    if (tool !== "select" || panning) return;
    if (!activeScene) {
      report(sceneError ?? rendererError ?? "Renderer scene is unavailable. Use the layer tree to select.");
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const world = screenToWorld(camera, event.clientX - rect.left, event.clientY - rect.top);
    const hit = topmostSelectable(page, hitSceneNodes, world.x, world.y);
    if (hit.id) {
      const node = page.nodes.find((item) => item.id.value === hit.id);
      if (node?.kind === "text") {
        openInlineEditor(hit.id);
      }
      return;
    }
    if (hit.blockedId && hit.reason) {
      report(describeSelectionBlock(page, hit.blockedId, hit.reason));
    }
  };

  const fitPage = () => {
    const live = getLiveViewSize();
    userMovedRef.current = true;
    setCamera(fitBounds(live, boundsForPage(page, activeScene?.nodes ?? null), 24));
  };

  const fitSelection = () => {
    const bounds = boundsForIds(page, activeScene?.nodes ?? null, selection);
    if (!bounds) {
      report("Nothing selectable is in the viewport.");
      return;
    }
    const live = getLiveViewSize();
    userMovedRef.current = true;
    setCamera(fitBounds(live, bounds, 24));
  };

  const zoomBy = (factor: number) => {
    const live = getLiveViewSize();
    userMovedRef.current = true;
    setCamera((current) => zoomAtPoint(current, live.width / 2, live.height / 2, current.zoom * factor));
  };

  const canvasActionsRef = React.useRef<CanvasActions | null>(null);
  canvasActionsRef.current = {
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(1 / 1.25),
    fitPage,
    fitSelection,
    deleteSelection,
    focus: () => viewRef.current?.focus(),
  };

  React.useEffect(() => {
    if (!bindCommands) return;
    bindCommands({
      zoomIn: () => canvasActionsRef.current?.zoomIn(),
      zoomOut: () => canvasActionsRef.current?.zoomOut(),
      fitPage: () => canvasActionsRef.current?.fitPage(),
      fitSelection: () => canvasActionsRef.current?.fitSelection(),
      deleteSelection: () => canvasActionsRef.current?.deleteSelection(),
      focus: () => canvasActionsRef.current?.focus(),
    });
    return () => bindCommands(null);
  }, [bindCommands]);

  const pixelGridLines = React.useMemo(
    () =>
      computePixelGridLines({
        camera,
        viewSize,
        scale: pixelPreviewScale,
        worldBounds:
          activeScene && sceneState
            ? { width: sceneState.worldWidth, height: sceneState.worldHeight }
            : null,
      }),
    [activeScene, camera, pixelPreviewScale, sceneState, viewSize],
  );

  const selectPixelPreviewScale = (next: PixelPreviewScale) => {
    setPixelPreviewScale(next);
    report(
      next === "off"
        ? "Podgląd pikselowy wyłączony."
        : `Podgląd pikselowy ${next}× (siatka pikseli od ${PIXEL_GRID_MIN_ZOOM * 100}%).`,
    );
  };

  const toggleOutlineMode = () => {
    setOutlineMode((prev) => {
      const next = !prev;
      report(next ? "Widok konturów włączony." : "Widok konturów wyłączony (pełny widok).");
      return next;
    });
  };

  return (
    <div className="lh-canvas-root">
      <div
        ref={viewRef}
        className={viewClass}
        role="application"
        aria-label="Design canvas"
        aria-keyshortcuts="1 2 3 4 V F R O Shift+O T H P + - ArrowUp ArrowDown ArrowLeft ArrowRight Delete Backspace Escape"
        aria-describedby={statusId}
        tabIndex={0}
        data-camera={`${camera.x.toFixed(1)},${camera.y.toFixed(1)},${camera.zoom.toFixed(3)}`}
        data-view-size={`${Math.round(viewSize.width)}x${Math.round(viewSize.height)}`}
        data-scene-revision={activeScene ? String(activeScene.revision) : "none"}
        data-pixel-preview-scale={pixelPreviewScale === "off" ? "off" : String(pixelPreviewScale)}
        data-pixel-preview-state={activeScene ? "ready" : "invalidated"}
        data-outline-mode={outlineMode ? "on" : "off"}
        data-artwork-theme={effectiveArtworkTheme(document)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelInteractions}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        onBlur={() => {
          spaceRef.current = false;
          setSpaceDown(false);
          cancelInteractions();
        }}
      >
        {surface.ok ? (
          <div
            className="lh-canvas-world"
            style={{
              width: activeScene && sceneState ? sceneState.worldWidth : surface.width,
              height: activeScene && sceneState ? sceneState.worldHeight : surface.height,
              transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
            }}
          >
            <canvas
              ref={bitmapRef}
              className={
                pixelPreviewScale !== "off"
                  ? "lh-canvas-bitmap lh-canvas-bitmap--pixel"
                  : "lh-canvas-bitmap"
              }
              width={activeScene?.width ?? (pixelPreviewScale === "off" ? surface.width : 0)}
              height={activeScene?.height ?? (pixelPreviewScale === "off" ? surface.height : 0)}
              style={{
                ...(pixelPreviewScale !== "off" && activeScene && sceneState
                  ? { width: sceneState.worldWidth, height: sceneState.worldHeight }
                  : {}),
                ...(outlineMode ? { visibility: "hidden" } : {}),
              }}
              data-pixel-preview-scale={pixelPreviewScale === "off" ? "off" : String(pixelPreviewScale)}
              data-pixel-preview-state={activeScene ? "ready" : "invalidated"}
              data-outline-mode={outlineMode ? "on" : "off"}
              data-image-layers={imageLayers
                .map(
                  (layer) =>
                    `${layer.nodeId},${layer.sha256},${layer.x},${layer.y},${layer.width},${layer.height}`,
                )
                .join(";")}
              aria-hidden="true"
            />
            {!outlineMode
              ? missingImageLayers.map((layer) => (
                  <div
                    key={`missing-${layer.nodeId}`}
                    className="lh-canvas-missing-asset"
                    data-missing-asset={layer.sha256}
                    data-node-id={layer.nodeId}
                    role="group"
                    aria-label={`Brak zasobu dla warstwy ${layer.name}`}
                    style={{
                      left: layer.x,
                      top: layer.y,
                      width: Math.max(24, layer.width),
                      height: Math.max(24, layer.height),
                    }}
                  >
                    <span className="lh-canvas-missing-asset__label">Brak zasobu</span>
                    <span className="lh-canvas-missing-asset__hash">{layer.sha256.slice(0, 12)}…</span>
                    <button
                      type="button"
                      className="lh-button lh-button--compact lh-canvas-missing-asset__action"
                      data-testid="reattach-asset-button"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        reattachNodeIdRef.current = layer.nodeId;
                        reattachInputRef.current?.click();
                      }}
                    >
                      Podepnij zasób
                    </button>
                  </div>
                ))
              : null}
          </div>
        ) : null}
        <input
          ref={reattachInputRef}
          type="file"
          accept=".svg,.png,.jpg,.jpeg"
          aria-label="Plik zasobu do ponownego podpięcia"
          data-testid="reattach-asset-input"
          style={{ display: "none" }}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0] ?? null;
            input.value = "";
            const nodeId = reattachNodeIdRef.current;
            reattachNodeIdRef.current = null;
            if (!file || !nodeId) return;
            if (!onReattachAsset) {
              report("Ponowne podpięcie zasobu nie jest dostępne.");
              return;
            }
            try {
              const result = await onReattachAsset(nodeId, file);
              if (!result.ok) {
                report(result.error ?? "Nie udało się ponownie podpiąć zasobu.");
                return;
              }
              const nodeName = page?.nodes.find((item) => item.id.value === nodeId)?.name ?? nodeId;
              report(`Ponownie podpięto zasób do ${nodeName}.`);
            } catch (error) {
              report(error instanceof Error ? error.message : String(error));
            }
          }}
        />
        <div className="lh-canvas-overlay">
          {page
            ? collectVisibleLayoutGrids(page, activeScene?.nodes ?? null, boxForNode).map((grid) => (
                <div
                  key={`layout-grid-${grid.nodeId}-${grid.gridId}`}
                  className="lh-canvas-layout-grid"
                  data-layout-grid-node={grid.nodeId}
                  data-layout-grid-id={grid.gridId}
                  data-layout-grid-col-width={String(Math.round(grid.columnWidth * 1000) / 1000)}
                >
                  {grid.tracks.map((track) => {
                    const topLeft = worldToScreen(camera, track.x, track.y);
                    return (
                      <div
                        key={`col-${track.index}`}
                        className="lh-canvas-layout-grid-col"
                        data-layout-grid-col={String(track.index)}
                        style={{
                          left: topLeft.x,
                          top: topLeft.y,
                          width: Math.max(1, track.width * camera.zoom),
                          height: Math.max(1, track.height * camera.zoom),
                        }}
                      />
                    );
                  })}
                </div>
              ))
            : null}
          {page
            ? collectVisibleBaselineGrids(
                document,
                page,
                activeScene?.nodes ?? null,
                boxForNode,
              ).map((bg) => {
                const frameLeft = worldToScreen(camera, bg.x, bg.y).x;
                const frameWidthPx = Math.max(1, bg.width * camera.zoom);
                return (
                  <div
                    key={`baseline-grid-${bg.nodeId}`}
                    className="lh-canvas-baseline-grid"
                    data-baseline-grid-node={bg.nodeId}
                    data-baseline-offset={String(bg.offset)}
                    data-baseline-step={String(bg.step)}
                    data-baseline-fallback={bg.fontStatus.isFallbackMeasurement ? "true" : "false"}
                    data-baseline-zoom={String(camera.zoom)}
                  >
                    {bg.lines.map((line) => {
                      const screenY = worldToScreen(camera, bg.x, line.worldY).y;
                      return (
                        <div
                          key={`baseline-line-${bg.nodeId}-${line.index}`}
                          className={
                            bg.fontStatus.isFallbackMeasurement
                              ? "lh-canvas-baseline-line lh-canvas-baseline-line--fallback"
                              : "lh-canvas-baseline-line"
                          }
                          data-baseline-local-y={String(line.localY)}
                          data-baseline-screen-y={String(Math.round(screenY * 100) / 100)}
                          style={{
                            left: frameLeft,
                            top: screenY,
                            width: frameWidthPx,
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })
            : null}
          {outlineMode && outlineShapes.length > 0 ? (
            <svg
              className="lh-canvas-outline-layer"
              data-outline-mode="on"
              aria-hidden="true"
              width={Math.max(1, Math.round(viewSize.width))}
              height={Math.max(1, Math.round(viewSize.height))}
            >
              {outlineShapes.map((shape) => {
                const topLeft = worldToScreen(camera, shape.x, shape.y);
                const w = Math.max(1, shape.width * camera.zoom);
                const h = Math.max(1, shape.height * camera.zoom);
                const cx = topLeft.x + w / 2;
                const cy = topLeft.y + h / 2;
                const transform =
                  shape.rotation !== 0 ? `rotate(${shape.rotation} ${cx} ${cy})` : undefined;
                const shapeClass =
                  shape.kind === "frame" || shape.kind === "group"
                    ? "lh-canvas-outline-shape lh-canvas-outline-shape--container"
                    : "lh-canvas-outline-shape";
                if (shape.kind === "ellipse") {
                  return (
                    <ellipse
                      key={`outline-${shape.id}`}
                      className={shapeClass}
                      data-outline-id={shape.id}
                      data-outline-kind={shape.kind}
                      cx={cx}
                      cy={cy}
                      rx={w / 2}
                      ry={h / 2}
                      fill="none"
                      transform={transform}
                    />
                  );
                }
                const r = shape.cornerRadius * camera.zoom;
                return (
                  <rect
                    key={`outline-${shape.id}`}
                    className={shapeClass}
                    data-outline-id={shape.id}
                    data-outline-kind={shape.kind}
                    x={topLeft.x}
                    y={topLeft.y}
                    width={w}
                    height={h}
                    rx={r > 0 ? r : undefined}
                    ry={r > 0 ? r : undefined}
                    fill="none"
                    transform={transform}
                  />
                );
              })}
            </svg>
          ) : null}
          {pixelPreviewScale !== "off" && pixelGridLines.length > 0 ? (
            <svg
              className="lh-canvas-pixel-grid"
              data-pixel-grid-scale={String(pixelPreviewScale)}
              aria-hidden="true"
              width={Math.max(1, Math.round(viewSize.width))}
              height={Math.max(1, Math.round(viewSize.height))}
            >
              {pixelGridLines.map((line, index) =>
                line.axis === "x" ? (
                  <line
                    key={`px-x-${index}`}
                    x1={line.screenPos}
                    y1={0}
                    x2={line.screenPos}
                    y2={Math.max(1, viewSize.height)}
                  />
                ) : (
                  <line
                    key={`px-y-${index}`}
                    x1={0}
                    y1={line.screenPos}
                    x2={Math.max(1, viewSize.width)}
                    y2={line.screenPos}
                  />
                ),
              )}
            </svg>
          ) : null}
          {snapGuides.map((guide, index) => {
            if (guide.axis === "x") {
              const topLeft = worldToScreen(camera, guide.value, guide.from);
              const bottom = worldToScreen(camera, guide.value, guide.to);
              return (
                <div
                  key={`x-${guide.value}-${index}`}
                  className="lh-canvas-guide lh-canvas-guide--x"
                  data-snap-axis="x"
                  data-snap-value={String(guide.value)}
                  style={{
                    left: topLeft.x,
                    top: topLeft.y,
                    height: Math.max(1, bottom.y - topLeft.y),
                  }}
                />
              );
            }
            const leftPt = worldToScreen(camera, guide.from, guide.value);
            const rightPt = worldToScreen(camera, guide.to, guide.value);
            return (
              <div
                key={`y-${guide.value}-${index}`}
                className="lh-canvas-guide lh-canvas-guide--y"
                data-snap-axis="y"
                data-snap-value={String(guide.value)}
                style={{
                  left: leftPt.x,
                  top: leftPt.y,
                  width: Math.max(1, rightPt.x - leftPt.x),
                }}
              />
            );
          })}
          {selectionBoxes.map((box) => {
            const origin = worldToScreen(camera, box.rect.x, box.rect.y);
            return (
              <div
                key={box.id}
                data-selection-id={box.id}
                data-selection-bounds={`${box.rect.x},${box.rect.y},${box.rect.width},${box.rect.height}`}
                className={
                  box.interactive
                    ? "lh-canvas-selection lh-canvas-selection--interactive"
                    : "lh-canvas-selection"
                }
                style={{
                  left: origin.x,
                  top: origin.y,
                  width: Math.max(1, box.rect.width * camera.zoom),
                  height: Math.max(1, box.rect.height * camera.zoom),
                }}
              >
                {HANDLES.map((handle) => (
                  <span
                    key={handle}
                    data-handle={box.interactive ? handle : undefined}
                    className={`lh-canvas-handle lh-canvas-handle--${handle}`}
                  />
                ))}
              </div>
            );
          })}
          {draftRect ? (
            <div
              className={tool === "ellipse" ? "lh-canvas-draft lh-canvas-draft--ellipse" : "lh-canvas-draft"}
              style={{
                left: worldToScreen(camera, draftRect.x, draftRect.y).x,
                top: worldToScreen(camera, draftRect.x, draftRect.y).y,
                width: draftRect.width * camera.zoom,
                height: draftRect.height * camera.zoom,
              }}
            />
          ) : null}
          {marqueeRect ? (
            <div
              className={`lh-canvas-marquee lh-canvas-marquee--${marqueeMode}`}
              data-marquee-mode={marqueeMode}
              style={{
                left: worldToScreen(camera, marqueeRect.x, marqueeRect.y).x,
                top: worldToScreen(camera, marqueeRect.x, marqueeRect.y).y,
                width: marqueeRect.width * camera.zoom,
                height: marqueeRect.height * camera.zoom,
              }}
            >
              <span className="lh-canvas-marquee-label">
                {marqueeMode === "intersect" ? "Intersect" : "Contain"}
              </span>
            </div>
          ) : null}
          {inlineNode && inlineRect ? (
            <InlineTextEditor
              key={`${pageId}:${inlineNode.id.value}`}
              nodeId={inlineNode.id.value}
              nodeName={inlineNode.name}
              pageId={pageId}
              initialText={inlineNode.text?.characters ?? ""}
              fontSize={inlineNode.text?.font_size ?? DEFAULT_TEXT_FONT_SIZE}
              rect={inlineRect}
              camera={camera}
              onCommit={(characters) => commitInlineText(inlineNode.id.value, characters)}
              onCancel={cancelInlineEdit}
            />
          ) : null}
        </div>
        <Minimap
          page={page}
          sceneNodes={activeScene?.nodes ?? null}
          camera={camera}
          viewSize={viewSize}
          onCameraChange={(next) => {
            userMovedRef.current = true;
            setCamera(next);
          }}
        />
      </div>
      {hitStack.length > 0 ? (
        <div className="lh-canvas-hit-list" role="group" aria-label="Objects under cursor">
          <h3 className="lh-canvas-hit-title">Objects under cursor</h3>
          <ul>
            {hitStack.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  className="lh-button lh-button--ghost lh-button--compact"
                  disabled={!hit.selectable}
                  aria-label={`${hit.name}, ${hit.kind}${hit.blockedReason ? `, ${hit.blockedReason}` : ""}`}
                  onClick={() => {
                    if (!hit.selectable) {
                      if (hit.blockedReason) report(describeSelectionBlock(page, hit.id, hit.blockedReason));
                      return;
                    }
                    onSelectionChange([hit.id]);
                    report(`Selected ${hit.name}.`);
                  }}
                >
                  {hit.name}
                  {hit.blockedReason ? ` (${hit.blockedReason})` : ""}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="lh-canvas-toolbar">
        <button type="button" className="lh-button lh-button--ghost lh-button--compact" onClick={() => zoomBy(1 / 1.25)}>
          Zoom out
        </button>
        <span className="lh-canvas-zoom">Zoom {Math.round(camera.zoom * 100)}%</span>
        <button type="button" className="lh-button lh-button--ghost lh-button--compact" onClick={() => zoomBy(1.25)}>
          Zoom in
        </button>
        <button type="button" className="lh-button lh-button--ghost lh-button--compact" onClick={fitPage}>
          Fit page
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          onClick={fitSelection}
          disabled={fitSelectionDisabled}
          aria-describedby={fitSelectionDisabledReason ? fitSelectionReasonId : undefined}
          title={fitSelectionDisabledReason}
        >
          Fit selection
        </button>
        {fitSelectionDisabledReason ? (
          <span id={fitSelectionReasonId} className="lh-sr-only">
            {fitSelectionDisabledReason}
          </span>
        ) : null}
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          onClick={duplicateSelection}
          disabled={selection.length === 0}
          aria-keyshortcuts="Control+D Meta+D"
          title="Duplicate selection (Ctrl/Cmd+D)"
        >
          Duplicate
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          aria-pressed={marqueeMode === "contain"}
          title="Marquee selection mode: intersect selects touching layers, contain selects fully enclosed layers"
          onClick={() => {
            setMarqueeMode((current) => {
              const next: MarqueeMode = current === "intersect" ? "contain" : "intersect";
              report(`Marquee mode: ${next}.`);
              return next;
            });
          }}
        >
          Marquee: {marqueeMode === "intersect" ? "Intersect" : "Contain"}
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          aria-pressed={snapEnabled}
          title="Toggle magnetic snapping (hold Alt while dragging to bypass)"
          onClick={toggleMagneticSnap}
        >
          {snapEnabled ? "Snap: On" : "Snap: Off"}
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          aria-pressed={pixelSnapEnabled}
          aria-keyshortcuts="p"
          title="Przyciąganie krawędzi do siatki pikseli (P; Alt omija)"
          onClick={togglePixelSnap}
        >
          {pixelSnapEnabled ? "Pixel snap: On" : "Pixel snap: Off"}
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          aria-pressed={outlineMode}
          aria-keyshortcuts="Shift+O"
          title="Tryb konturów bez wypełnień (Shift+O)"
          onClick={toggleOutlineMode}
        >
          {outlineMode ? "Kontury: Wł" : "Kontury: Wył"}
        </button>
        <div className="lh-canvas-pixel-group" role="group" aria-label="Podgląd pikselowy">
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            aria-pressed={pixelPreviewScale === "off"}
            aria-label="Podgląd pikselowy: Wyłączony"
            onClick={() => selectPixelPreviewScale("off")}
          >
            Piksele: Wył
          </button>
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            aria-pressed={pixelPreviewScale === 1}
            aria-label="Podgląd pikselowy: 1×"
            onClick={() => selectPixelPreviewScale(1)}
          >
            1×
          </button>
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            aria-pressed={pixelPreviewScale === 2}
            aria-label="Podgląd pikselowy: 2×"
            onClick={() => selectPixelPreviewScale(2)}
          >
            2×
          </button>
        </div>
        <span>Revision {document.manifest.revision}</span>
      </div>
      <p id={statusId} className="lh-canvas-status" role="status">{status}</p>
      <p className="lh-canvas-note">
        Create tools (Frame F, Prostokąt R, Elipsa O, Text T): drag on the canvas, or press Enter to create in view. Double-click an existing text layer, or select it and press Enter, to edit inline (Control+Enter commits, Escape cancels). Drag selected layers or handles to move/resize (Alt bypasses snap). Pan with Hand (H), Space+drag, or the wheel.
      </p>
      {rendererError ? <p className="lh-canvas-alert" role="alert">{rendererError}</p> : null}
      {sceneError ? <p className="lh-canvas-alert" role="alert">{sceneError}</p> : null}
      {surface.ok && surface.warnings.length > 0 ? (
        <ul className="lh-canvas-diagnostics">
          {surface.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      {activeScene && activeScene.diagnostics.length > 0 ? (
        <details className="lh-canvas-diagnostics">
          <summary>Renderer diagnostics ({activeScene.diagnostics.length})</summary>
          <ul>
            {activeScene.diagnostics.map((item, index) => (
              <li key={`${item.code}-${item.nodeId ?? "document"}-${index}`}>
                {item.code}
                {item.nodeId ? ` (${item.nodeId})` : ""}: {item.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {renderer && activeScene ? <p className="lh-canvas-note">Renderer ready.</p> : null}
    </div>
  );
};
