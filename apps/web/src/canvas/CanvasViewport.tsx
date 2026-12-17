import * as React from "react";
import type { ApplyResult, CommandResult, Document, PreviewResult } from "@layouthero/core";
import { toJson } from "@layouthero/core";
import type { RustRenderer } from "@layouthero/renderer";
import { fitBounds, normalizeRect, panBy, worldToScreen, zoomAtPoint, screenToWorld } from "./camera.ts";
import "./canvas.css";
import {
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
import {
  boundsForIds,
  boundsForPage,
  describeSelectionBlock,
  toggleSelection,
  topmostSelectable,
  topmostIds,
} from "./selection.ts";
import { surfaceForPage } from "./surface.ts";
import type { Camera, CanvasBatch, CanvasTool, Rect } from "./types.ts";
import { loadCanvasRenderer } from "./wasmArtifact.ts";
import { updateNodeCommand } from "./nodeCommand.ts";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

interface Draft {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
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
}) => {
  const page = document.manifest.pages.find((item) => item.id.value === pageId) ?? null;
  const viewRef = React.useRef<HTMLDivElement>(null);
  const bitmapRef = React.useRef<HTMLCanvasElement>(null);
  const userMovedRef = React.useRef(false);
  const spaceRef = React.useRef(false);
  const panRef = React.useRef<{ pointerId: number; x: number; y: number; camera: Camera } | null>(null);
  const draftRef = React.useRef<Draft | null>(null);
  const [camera, setCamera] = React.useState<Camera>(initialCamera ?? { x: 0, y: 0, zoom: 1 });
  const [viewSize, setViewSize] = React.useState({ width: 0, height: 0 });
  const [spaceDown, setSpaceDown] = React.useState(false);
  const [draft, setDraftState] = React.useState<Draft | null>(null);
  const [status, setStatus] = React.useState("Commands go through the document command service. This canvas does not save.");
  const [rendererError, setRendererError] = React.useState<string | null>(null);
  const [sceneError, setSceneError] = React.useState<string | null>(null);
  const [renderer, setRenderer] = React.useState<RustRenderer | null>(null);
  const [scene, setScene] = React.useState<Awaited<ReturnType<RustRenderer["project"]>> | null>(null);
  const statusId = React.useId();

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

  React.useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const read = () => {
      const rect = view.getBoundingClientRect();
      const width = rect.width || view.clientWidth;
      const height = rect.height || view.clientHeight;
      const next = width >= 2 && height >= 2 ? { width, height } : { width: 640, height: 400 };
      setViewSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(view);
    return () => observer.disconnect();
  }, []);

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

  const wire = React.useMemo(() => toJson(document), [document]);
  const surface = React.useMemo(() => (page ? surfaceForPage(page) : null), [page]);

  React.useEffect(() => {
    if (!renderer || !page || !surface) {
      setScene(null);
      return;
    }
    if (page.ordered_root_ids.length === 0) {
      setScene(null);
      setSceneError(null);
      return;
    }
    if (!surface.ok) {
      setScene(null);
      setSceneError(surface.error);
      return;
    }
    try {
      const projected = renderer.projectShapes(document, surface.width, surface.height);
      if (toJson(document) !== wire) {
        setScene(null);
        setSceneError("The document changed while the renderer was reading it.");
        return;
      }
      setScene((current) =>
        current &&
        current.layoutContentHash === projected.layoutContentHash &&
        current.revision === projected.revision &&
        current.width === projected.width &&
        current.height === projected.height
          ? current
          : projected,
      );
      setSceneError(null);
    } catch (error) {
      setScene(null);
      setSceneError(error instanceof Error ? error.message : String(error));
    }
  }, [renderer, document, page, surface, wire]);

  React.useEffect(() => {
    const canvas = bitmapRef.current;
    if (!canvas || !scene) return;
    const context = canvas.getContext("2d");
    if (!context) {
      setSceneError("2D canvas is unavailable in this browser.");
      return;
    }
    if (scene.rgba.byteLength !== scene.width * scene.height * 4) {
      setSceneError("Renderer RGBA size does not match the surface.");
      return;
    }
    canvas.width = scene.width;
    canvas.height = scene.height;
    const image = context.createImageData(scene.width, scene.height);
    image.data.set(scene.rgba);
    context.putImageData(image, 0, 0);
  }, [scene]);

  React.useEffect(() => {
    if (initialCamera || userMovedRef.current || !page) return;
    if (viewSize.width < 2 || viewSize.height < 2) return;
    setCamera(fitBounds(viewSize, boundsForPage(page, scene?.nodes ?? null), 24));
  }, [initialCamera, page, scene, viewSize]);

  React.useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      userMovedRef.current = true;
      const rect = view.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height || viewSize.height : 1;
      if (event.ctrlKey || event.metaKey) {
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        setCamera((current) => zoomAtPoint(current, sx, sy, current.zoom * factor));
      } else {
        setCamera((current) => panBy(current, -event.deltaX * unit, -event.deltaY * unit));
      }
    };
    view.addEventListener("wheel", onWheel, { passive: false });
    return () => view.removeEventListener("wheel", onWheel);
  }, [viewSize.height]);

  React.useEffect(() => {
    setDraft(null);
  }, [tool, setDraft]);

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

  const selectionBoxes: Array<{ id: string; rect: Rect }> = [];
  for (const id of selection) {
    const sceneNode = scene?.nodes.find((node) => node.id === id);
    const geometry = page.nodes.find((node) => node.id.value === id)?.geometry;
    const source = sceneNode ?? geometry;
    if (!source) continue;
    selectionBoxes.push({
      id,
      rect: { x: source.x, y: source.y, width: source.width, height: source.height },
    });
  }

  const draftRect = draft ? normalizeRect(draft.x0, draft.y0, draft.x1, draft.y1) : null;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (panning || spaceRef.current) {
      panRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, camera };
      return;
    }
    const world = pointFromEvent(event);
    if (tool === "frame" || tool === "rect" || tool === "ellipse" || tool === "text") {
      setDraft({ x0: world.x, y0: world.y, x1: world.x, y1: world.y });
      return;
    }
    if (!scene) {
      if (!event.shiftKey) onSelectionChange([]);
      report(sceneError ?? rendererError ?? "Renderer scene is unavailable. Use the layer tree to select.");
      return;
    }
    const hit = topmostSelectable(page, scene.nodes, world.x, world.y);
    if (hit.id) {
      onSelectionChange(event.shiftKey ? toggleSelection(selection, hit.id) : [hit.id]);
      const name = page.nodes.find((node) => node.id.value === hit.id)?.name ?? hit.id;
      const skipped =
        hit.blockedId && hit.reason
          ? ` Skipped ${describeSelectionBlock(page, hit.blockedId, hit.reason)}`
          : "";
      report(`Selected ${name}.${skipped}`);
      return;
    }
    if (!event.shiftKey) onSelectionChange([]);
    if (hit.blockedId && hit.reason) {
      report(describeSelectionBlock(page, hit.blockedId, hit.reason));
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      userMovedRef.current = true;
      setCamera(panBy(pan.camera, event.clientX - pan.x, event.clientY - pan.y));
      return;
    }
    if (!draftRef.current) return;
    const world = pointFromEvent(event);
    setDraft({ ...draftRef.current, x1: world.x, y1: world.y });
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current?.pointerId === event.pointerId) {
      panRef.current = null;
      return;
    }
    const current = draftRef.current;
    if (!current) return;
    const world = pointFromEvent(event);
    setDraft(null);
    const rect = normalizeRect(current.x0, current.y0, world.x, world.y);
    if (!rect) {
      if (tool === "text") {
        commitCreatedNode("text", {
          x: Math.round(current.x0),
          y: Math.round(current.y0),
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
      spaceRef.current = true;
      setSpaceDown(true);
      return;
    }
    if (event.key === "Escape") {
      if (draftRef.current) {
        event.preventDefault();
        setDraft(null);
        report("Preview cancelled.");
      } else if (selection.length > 0) {
        event.preventDefault();
        onSelectionChange([]);
      } else if (tool !== "select") {
        event.preventDefault();
        onToolChange("select");
      }
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelection();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "v") {
      onToolChange("select");
    } else if (key === "f") {
      onToolChange("frame");
    } else if (key === "r") {
      onToolChange("rect");
    } else if (key === "o") {
      onToolChange("ellipse");
    } else if (key === "t") {
      onToolChange("text");
    } else if (key === "h") {
      onToolChange("hand");
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      userMovedRef.current = true;
      setCamera((current) => zoomAtPoint(current, viewSize.width / 2, viewSize.height / 2, current.zoom * 1.25));
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      userMovedRef.current = true;
      setCamera((current) => zoomAtPoint(current, viewSize.width / 2, viewSize.height / 2, current.zoom / 1.25));
    } else if (
      event.key === "Enter" &&
      (tool === "frame" || tool === "rect" || tool === "ellipse" || tool === "text") &&
      !draftRef.current
    ) {
      event.preventDefault();
      const bounds = boundsForPage(page, scene?.nodes ?? null);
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
    } else if (
      (key === "arrowup" || key === "arrowdown" || key === "arrowleft" || key === "arrowright") &&
      selection.length === 1
    ) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const dx = key === "arrowright" ? step : key === "arrowleft" ? -step : 0;
      const dy = key === "arrowdown" ? step : key === "arrowup" ? -step : 0;
      const node = page.nodes.find((item) => item.id.value === selection[0]);
      if (!node) return;
      const built = updateNodeCommand({
        document,
        pageId,
        id: selection[0],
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
    }
  };

  const fitPage = () => {
    userMovedRef.current = true;
    setCamera(fitBounds(viewSize, boundsForPage(page, scene?.nodes ?? null), 24));
  };

  const fitSelection = () => {
    const bounds = boundsForIds(page, scene?.nodes ?? null, selection);
    if (!bounds) {
      report("Nothing selectable is in the viewport.");
      return;
    }
    userMovedRef.current = true;
    setCamera(fitBounds(viewSize, bounds, 24));
  };

  const zoomBy = (factor: number) => {
    userMovedRef.current = true;
    setCamera((current) => zoomAtPoint(current, viewSize.width / 2, viewSize.height / 2, current.zoom * factor));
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

  return (
    <div className="lh-canvas-root">
      <div
        ref={viewRef}
        className={viewClass}
        role="application"
        aria-label="Design canvas"
        aria-keyshortcuts="V F R O T H + - strzałki Delete"
        aria-describedby={statusId}
        tabIndex={0}
        data-camera={`${camera.x.toFixed(1)},${camera.y.toFixed(1)},${camera.zoom.toFixed(3)}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
        onBlur={() => {
          spaceRef.current = false;
          setSpaceDown(false);
        }}
      >
        {surface.ok ? (
          <div
            className="lh-canvas-world"
            style={{
              width: surface.width,
              height: surface.height,
              transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
            }}
          >
            <canvas
              ref={bitmapRef}
              className="lh-canvas-bitmap"
              width={surface.width}
              height={surface.height}
              aria-hidden="true"
            />
          </div>
        ) : null}
        <div className="lh-canvas-overlay">
          {selectionBoxes.map((box) => {
            const origin = worldToScreen(camera, box.rect.x, box.rect.y);
            return (
              <div
                key={box.id}
                className="lh-canvas-selection"
                style={{
                  left: origin.x,
                  top: origin.y,
                  width: Math.max(1, box.rect.width * camera.zoom),
                  height: Math.max(1, box.rect.height * camera.zoom),
                }}
              >
                {HANDLES.map((handle) => (
                  <span key={handle} className={`lh-canvas-handle lh-canvas-handle--${handle}`} />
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
        </div>
      </div>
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
          disabled={selection.length === 0}
        >
          Fit selection
        </button>
        <span>Revision {document.manifest.revision}</span>
      </div>
      <p id={statusId} className="lh-canvas-status" role="status">{status}</p>
      <p className="lh-canvas-note">
        Create tools (Frame F, Prostokąt R, Elipsa O, Text T): drag on the canvas, or press Enter to create in view. Pan with Hand (H), Space+drag, or the wheel.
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
      {scene && scene.diagnostics.length > 0 ? (
        <details className="lh-canvas-diagnostics">
          <summary>Renderer diagnostics ({scene.diagnostics.length})</summary>
          <ul>
            {scene.diagnostics.map((item, index) => (
              <li key={`${item.code}-${item.nodeId ?? "document"}-${index}`}>
                {item.code}
                {item.nodeId ? ` (${item.nodeId})` : ""}: {item.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {renderer && scene ? <p className="lh-canvas-note">Renderer ready.</p> : null}
    </div>
  );
};
