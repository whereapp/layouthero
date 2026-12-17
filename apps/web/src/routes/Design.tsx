import * as React from "react";
import {
  effectiveArtworkTheme,
  type ApplyResult,
  type CommandResult,
  type Document,
  type Node,
  type PreviewResult,
  createId,
  MAX_COORDINATE,
  sanitizeSvg,
  sha256Hex,
  validateImage,
} from "@layouthero/core";
import { Button } from "../components/Button";
import { Drawer } from "../components/Drawer";
import { ImportWizard, type ImportDiagnostic, type ImportFileKind } from "../components/ImportWizard";
import { AssetPanel, type Asset } from "../components/AssetPanel";
import { CanvasViewport, type CanvasActions } from "../canvas/CanvasViewport.tsx";
import { LayerTree } from "../canvas/LayerTree.tsx";
import { LibraryPanel } from "../canvas/LibraryPanel.tsx";
import { InspectorPanel } from "../canvas/InspectorPanel.tsx";
import { setArtworkThemeCommand } from "../canvas/tokenCommand.ts";
import type { CanvasBatch, CanvasTool, SceneBox } from "../canvas/types.ts";
import type { RustRenderer } from "@layouthero/renderer";
import { EditorChrome } from "../editor/EditorChrome.tsx";
import type { EditorSession } from "../editor/useEditorSession.ts";

const PANELS = {
  layers: { title: "Layers", description: "No layers on this page." },
  library: { title: "Library", description: "Tokens & design library." },
  inspector: { title: "Inspector", description: "No selection." },
} as const;

type Panel = keyof typeof PANELS;
type LeftTab = "layers" | "library";

export interface DesignProps {
  document?: Document;
  pageId?: string;
  onCommand?: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>;
  editor?: EditorSession;
}

export const Design: React.FC<DesignProps> = ({
  document,
  pageId,
  onCommand,
  onPreview,
  loadRenderer,
  editor,
}) => {
  const [activePanel, setActivePanel] = React.useState<Panel | null>(null);
  const [leftTab, setLeftTab] = React.useState<LeftTab>("layers");
  const [tool, setTool] = React.useState<CanvasTool>("select");
  const [selection, setSelection] = React.useState<string[]>([]);
  const [importOpen, setImportOpen] = React.useState(false);
  const [assetPanelOpen, setAssetPanelOpen] = React.useState(false);
  const [assets, setAssets] = React.useState<Asset[]>([]);
  const [assetBytes, setAssetBytes] = React.useState<Record<string, Uint8Array>>({});
  const [projectedNodes, setProjectedNodes] = React.useState<readonly SceneBox[] | null>(null);

  const dataUrlFor = (kind: ImportFileKind, data: Uint8Array): string => {
    let base64 = "";
    for (let i = 0; i < data.length; i++) {
      base64 += String.fromCharCode(data[i]!);
    }
    const encoded = btoa(base64);
    switch (kind) {
      case "svg":
        return `data:image/svg+xml;base64,${encoded}`;
      case "png":
        return `data:image/png;base64,${encoded}`;
      case "jpeg":
        return `data:image/jpeg;base64,${encoded}`;
      default:
        return `data:application/octet-stream;base64,${encoded}`;
    }
  };

  const placeAsset = (asset: Asset): void => {
    if (!document || !pageId || !onCommand) return;
    const node: Node = {
      id: createId(),
      kind: "image",
      name: asset.id,
      parent_id: null,
      children: [],
      visible: true,
      locked: false,
      geometry: {
        x: 20,
        y: 20,
        width: asset.width ?? 120,
        height: asset.height ?? 120,
        rotation: 0,
      },
      layout: { kind: "none" },
      size_mode: ["fixed", "fixed"],
      min: [0, 0],
      max: [MAX_COORDINATE, MAX_COORDINATE],
      paint: { kind: "none" },
      asset_ref: asset.sha256,
      component_ref: null,
      overrides: {},
      semantic_role: null,
    };
    const batch: CanvasBatch = {
      expected_revision: document.manifest.revision,
      operations: [{ kind: "CreateNode", node }],
    };
    const result = onCommand(batch);
    if (!result.ok) {
      editor?.notify?.(`Failed to place asset: ${result.error.message}`);
    }
  };

  const handleImport = async (
    kind: ImportFileKind,
    rawData: Uint8Array,
    diagnostics: ImportDiagnostic[],
  ): Promise<void> => {
    if (diagnostics.some((d) => d.kind === "error")) return;
    let data = rawData;
    if (kind === "svg") {
      const sanitized = sanitizeSvg(new TextDecoder().decode(rawData));
      if (!sanitized.svg) return;
      data = new TextEncoder().encode(sanitized.svg);
    }
    const sha256 = await sha256Hex(data);
    if (assetBytes[sha256]) {
      placeAsset(assets.find((a) => a.sha256 === sha256)!);
      return;
    }
    let mime_type: string;
    let width: number | undefined;
    let height: number | undefined;
    if (kind === "svg") {
      mime_type = "image/svg+xml";
    } else if (kind === "png") {
      mime_type = "image/png";
    } else if (kind === "jpeg") {
      mime_type = "image/jpeg";
      const result = validateImage(data);
      if (result.ok) {
        width = result.info?.width;
        height = result.info?.height;
      }
    } else {
      editor?.notify?.(".lhproj archive import verified; document replacement is not wired in this alpha.");
      return;
    }
    const entry: Asset = {
      id: `asset-${sha256.slice(0, 8)}`,
      sha256,
      mime_type,
      byte_size: data.length,
      width,
      height,
      url: dataUrlFor(kind, data),
    };
    setAssetBytes((prev) => ({ ...prev, [sha256]: data }));
    setAssets((prev) =>
      prev.some((a) => a.sha256 === sha256) ? prev : [...prev, entry],
    );
    placeAsset(entry);
  };
  const layersTrigger = React.useRef<HTMLButtonElement>(null);
  const libraryTrigger = React.useRef<HTMLButtonElement>(null);
  const inspectorTrigger = React.useRef<HTMLButtonElement>(null);
  const canvasActions = React.useRef<CanvasActions | null>(null);
  const [canvasReady, setCanvasReady] = React.useState(false);
  const bindCommands = React.useCallback((actions: CanvasActions | null) => {
    canvasActions.current = actions;
    setCanvasReady(actions !== null);
  }, []);
  const closePanel = React.useCallback(() => setActivePanel(null), []);
  const drawerId = React.useId();
  const panel = activePanel && PANELS[activePanel];
  const page = document && pageId
    ? document.manifest.pages.find((item) => item.id.value === pageId) ?? null
    : null;
  const hasPage = Boolean(document && pageId && page);
  const canEdit = Boolean(hasPage && onCommand);
  const artworkTheme = document ? effectiveArtworkTheme(document) : "light";

  React.useEffect(() => {
    const desktop = window.matchMedia?.("(min-width: 1025px)");
    const handleResize = (event: MediaQueryListEvent) => {
      if (event.matches) closePanel();
    };
    desktop?.addEventListener("change", handleResize);
    return () => desktop?.removeEventListener("change", handleResize);
  }, [closePanel]);

  React.useEffect(() => {
    if (!page) return;
    const ids = new Set(page.nodes.map((node) => node.id.value));
    setSelection((current) => {
      const next = current.filter((id) => ids.has(id));
      return next.length === current.length ? current : next;
    });
  }, [page]);

  const inspectorText = React.useMemo(() => {
    if (!page || selection.length === 0) return PANELS.inspector.description;
    if (selection.length > 1) return `${selection.length} layers selected.`;
    const node = page.nodes.find((item) => item.id.value === selection[0]);
    return node ? `Selected ${node.name} (${node.kind}).` : PANELS.inspector.description;
  }, [page, selection]);

  const tree = hasPage && document && pageId ? (
    <LayerTree
      document={document}
      pageId={pageId}
      selection={selection}
      onSelectionChange={setSelection}
    />
  ) : null;

  return (
    <div className="lh-route lh-design">
      <h1>Design</h1>
      <p className="lh-subtitle">Canvas editor. Frame, shape, text, and layer tools.</p>
      <div className="lh-design-toolbar">
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "select" : undefined}
          onClick={() => setTool("select")}
        >
          Select (V)
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "frame" : undefined}
          onClick={() => setTool("frame")}
        >
          Frame (F)
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "rect" : undefined}
          onClick={() => setTool("rect")}
        >
          Prostokąt (R)
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "ellipse" : undefined}
          onClick={() => setTool("ellipse")}
        >
          Elipsa (O)
        </Button>
        <Button variant="ghost" size="compact" disabled title="Other shape editing is not part of this canvas.">
          Shape
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "text" : undefined}
          onClick={() => setTool("text")}
        >
          Text (T)
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!canEdit}
          aria-pressed={canEdit ? tool === "hand" : undefined}
          onClick={() => setTool("hand")}
        >
          Hand (H)
        </Button>
        {editor ? (
          <EditorChrome
            editor={editor}
            canEdit={canEdit}
            selectionCount={selection.length}
            canvasReady={canvasReady}
            tool={tool}
            onTool={setTool}
            canvasActions={canvasActions}
          />
        ) : null}
        {canEdit && document ? (
          <Button
            variant="ghost"
            size="compact"
            aria-label="Toggle artwork theme"
            aria-pressed={artworkTheme === "dark"}
            onClick={() => {
              const nextTheme = artworkTheme === "light" ? "dark" : "light";
              const built = setArtworkThemeCommand({ document, theme: nextTheme });
              if (built.ok) onCommand?.(built.batch);
            }}
          >
            Artwork: {artworkTheme === "dark" ? "Dark" : "Light"}
          </Button>
        ) : null}
        {canEdit && document ? (
          <>
            <Button variant="ghost" size="compact" onClick={() => setImportOpen(true)}>
              Import
            </Button>
            <Button variant="ghost" size="compact" onClick={() => setAssetPanelOpen(true)}>
              Assets
            </Button>
          </>
        ) : null}
      </div>
      <div className="lh-design-panel-controls">
        <Button
          ref={layersTrigger}
          variant="ghost"
          size="compact"
          aria-haspopup="dialog"
          aria-expanded={activePanel === "layers"}
          aria-controls={activePanel === "layers" ? drawerId : undefined}
          onClick={() => setActivePanel("layers")}
        >
          Layers
        </Button>
        <Button
          ref={libraryTrigger}
          variant="ghost"
          size="compact"
          aria-haspopup="dialog"
          aria-expanded={activePanel === "library"}
          aria-controls={activePanel === "library" ? drawerId : undefined}
          onClick={() => setActivePanel("library")}
        >
          Library
        </Button>
        <Button
          ref={inspectorTrigger}
          variant="ghost"
          size="compact"
          aria-haspopup="dialog"
          aria-expanded={activePanel === "inspector"}
          aria-controls={activePanel === "inspector" ? drawerId : undefined}
          onClick={() => setActivePanel("inspector")}
        >
          Inspector
        </Button>
      </div>
      <div className="lh-design-workspace">
        <aside className="lh-design-panel" aria-label="Layers" tabIndex={-1}>
          <div className="lh-design-panel-tabs" role="tablist" aria-label="Panel lewy">
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "layers"}
              className={`lh-design-panel-tab ${leftTab === "layers" ? "lh-design-panel-tab--active" : ""}`}
              onClick={() => setLeftTab("layers")}
            >
              Layers
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "library"}
              className={`lh-design-panel-tab ${leftTab === "library" ? "lh-design-panel-tab--active" : ""}`}
              onClick={() => setLeftTab("library")}
            >
              Library
            </button>
          </div>
          {leftTab === "layers" ? (
            <>
              <h2>{PANELS.layers.title}</h2>
              {tree ?? <p>{PANELS.layers.description}</p>}
            </>
          ) : (
            <>
              <h2>{PANELS.library.title}</h2>
              {hasPage && onCommand ? (
                <LibraryPanel
                  document={document!}
                  pageId={pageId!}
                  selection={selection}
                  onCommand={onCommand}
                  onPreview={onPreview}
                  onSelectionChange={setSelection}
                />
              ) : (
                <p>{PANELS.library.description}</p>
              )}
            </>
          )}
        </aside>
        <section className="lh-design-canvas" aria-label="Canvas">
          {!document ? (
            <div className="lh-canvas-placeholder">
              <p>Empty canvas. Editing tools are not available yet.</p>
            </div>
          ) : !pageId || !page ? (
            <p className="lh-canvas-alert" role="alert">
              Canvas needs a page that belongs to this document. Nothing was invented or saved.
            </p>
          ) : !onCommand ? (
            <p className="lh-canvas-alert" role="alert">
              Frame commands are not connected. Pass onCommand through DocumentStore.applyBatch. This screen does not save.
            </p>
          ) : (
            <CanvasViewport
              document={document}
              pageId={pageId}
              tool={tool}
              onToolChange={setTool}
              selection={selection}
              onSelectionChange={setSelection}
              onCommand={onCommand}
              onPreview={onPreview}
              loadRenderer={loadRenderer}
              bindCommands={editor ? bindCommands : undefined}
              onSceneChange={setProjectedNodes}
            />
          )}
        </section>
        <aside className="lh-design-panel" aria-label="Inspector" tabIndex={-1}>
          <h2>{PANELS.inspector.title}</h2>
          {hasPage && onCommand ? (
            <InspectorPanel
              document={document!}
              pageId={pageId!}
              selection={selection}
              onCommand={onCommand}
              onPreview={onPreview}
              onSelectionChange={setSelection}
              projectedNodes={projectedNodes}
            />
          ) : (
            <p>{inspectorText}</p>
          )}
        </aside>
      </div>
      {panel && (
        <Drawer
          isOpen
          title={panel.title}
          drawerId={drawerId}
          onClose={closePanel}
          triggerRef={
            activePanel === "layers"
              ? layersTrigger
              : activePanel === "library"
                ? libraryTrigger
                : inspectorTrigger
          }
        >
          {activePanel === "layers" && hasPage ? (
            <LayerTree
              document={document!}
              pageId={pageId!}
              selection={selection}
              onSelectionChange={setSelection}
            />
          ) : activePanel === "library" && hasPage && onCommand ? (
            <LibraryPanel
              document={document!}
              pageId={pageId!}
              selection={selection}
              onCommand={onCommand}
              onPreview={onPreview}
              onSelectionChange={setSelection}
            />
          ) : activePanel === "inspector" && hasPage && onCommand ? (
            <InspectorPanel
              document={document!}
              pageId={pageId!}
              selection={selection}
              onCommand={onCommand}
              onPreview={onPreview}
              onSelectionChange={setSelection}
              projectedNodes={projectedNodes}
            />
          ) : (
            <p>{activePanel === "inspector" ? inspectorText : panel.description}</p>
          )}
        </Drawer>
      )}
      <ImportWizard
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
      />
      <AssetPanel
        isOpen={assetPanelOpen}
        onClose={() => setAssetPanelOpen(false)}
        assets={assets}
        onPlace={placeAsset}
        onImport={() => setImportOpen(true)}
        onRemove={(sha256) => {
          setAssetBytes((prev) => {
            const next = { ...prev };
            delete next[sha256];
            return next;
          });
          setAssets((prev) => prev.filter((a) => a.sha256 !== sha256));
        }}
      />
    </div>
  );
};
