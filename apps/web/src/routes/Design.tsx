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
  parseId,
  sanitizeSvg,
  sha256Hex,
  validateImage,
  packArchive,
  unpackArchive,
  validateStrict,
  type AssetManifest,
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
import {
  StorageError,
  type LoadedAsset,
  type ProjectAssetDraft,
  type ProjectAssetList,
  type StorageResult,
} from "../storage/index.ts";

const PANELS = {
  layers: { title: "Layers", description: "No layers on this page." },
  library: { title: "Library", description: "Tokens & design library." },
  inspector: { title: "Inspector", description: "No selection." },
} as const;

type Panel = keyof typeof PANELS;
type LeftTab = "layers" | "library";

export interface DesignAssetPersistence {
  load: () => Promise<StorageResult<ProjectAssetList>>;
  save: (draft: ProjectAssetDraft) => Promise<StorageResult<LoadedAsset>>;
  remove: (sha256: string) => Promise<StorageResult<{ sha256: string }>>;
}

export interface DesignProps {
  document?: Document;
  pageId?: string;
  onCommand?: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>;
  editor?: EditorSession;
  previewWidth?: number;
  assetPersistence?: DesignAssetPersistence;
  onImportLhproj?: (document: Document, assets: LoadedAsset[]) => void;
  onOpenCopyProject?: (projectId: string, pageId: string) => void;
}

export const Design: React.FC<DesignProps> = ({
  document,
  pageId,
  onCommand,
  onPreview,
  loadRenderer,
  editor,
  previewWidth = 1440,
  assetPersistence,
  onImportLhproj,
  onOpenCopyProject,
}) => {
  const [activePanel, setActivePanel] = React.useState<Panel | null>(null);
  const [leftTab, setLeftTab] = React.useState<LeftTab>("layers");
  const [tool, setTool] = React.useState<CanvasTool>("select");
  const [selection, setSelection] = React.useState<string[]>([]);
  const [importOpen, setImportOpen] = React.useState(false);
  const [assetPanelOpen, setAssetPanelOpen] = React.useState(false);
  const [previewWidthState, setPreviewWidthState] = React.useState(previewWidth);
  const [assets, setAssets] = React.useState<Asset[]>([]);
  const [assetBytes, setAssetBytes] = React.useState<Record<string, Uint8Array>>({});
  const [projectedNodes, setProjectedNodes] = React.useState<readonly SceneBox[] | null>(null);
  const assetEpoch = React.useRef(0);
  const notifyAsset = React.useRef(editor?.notify);
  notifyAsset.current = editor?.notify;

  const rememberAsset = React.useCallback((entry: Asset, bytes: Uint8Array) => {
    setAssetBytes((prev) => ({ ...prev, [entry.sha256]: bytes }));
    setAssets((prev) => (prev.some((item) => item.sha256 === entry.sha256) ? prev : [...prev, entry]));
  }, []);

  function dataUrlFor(kind: ImportFileKind, data: Uint8Array): string {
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
  }

  function panelAsset(asset: LoadedAsset): Asset {
    const kind: ImportFileKind =
      asset.mimeType === "image/svg+xml" ? "svg" : asset.mimeType === "image/png" ? "png" : "jpeg";
    return {
      id: `asset-${asset.sha256.slice(0, 8)}`,
      sha256: asset.sha256,
      mime_type: asset.mimeType,
      byte_size: asset.byteSize,
      width: asset.width ?? undefined,
      height: asset.height ?? undefined,
      license: asset.license ?? undefined,
      source: asset.source ?? undefined,
      url: dataUrlFor(kind, asset.bytes),
    };
  }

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
      operations: [{ kind: "CreateNode", node, page_id: parseId(pageId) }],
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
    if (kind !== "svg" && kind !== "png" && kind !== "jpeg") {
      if (kind !== "lhproj") return;
      // Parse .lhproj archive: simple length-prefixed format created by handleExportLhproj
      let offset = 0;
      const readName = (): string | null => {
        if (offset + 4 > rawData.length) return null;
        const nameLen = new DataView(rawData.buffer, rawData.byteOffset + offset, 4).getUint32(0, true);
        offset += 4;
        if (offset + nameLen > rawData.length) return null;
        const name = new TextDecoder().decode(rawData.subarray(offset, offset + nameLen));
        offset += nameLen;
        return name;
      };
      const readData = (): Uint8Array | null => {
        if (offset + 4 > rawData.length) return null;
        const dataLen = new DataView(rawData.buffer, rawData.byteOffset + offset, 4).getUint32(0, true);
        offset += 4;
        if (offset + dataLen > rawData.length) return null;
        const data = rawData.subarray(offset, offset + dataLen);
        offset += dataLen;
        return data;
      };
      const entries: { name: string; data: Uint8Array }[] = [];
      while (true) {
        const name = readName();
        if (name === null) break;
        const data = readData();
        if (data === null) break;
        entries.push({ name, data });
      }
      const unpacked = await unpackArchive(entries);
      if (!unpacked.ok || !unpacked.archive) {
        editor?.notify?.(`Import failed: ${unpacked.errors.join(", ")}`);
        return;
      }
      const { manifest, document: importedDocument, assets: importedAssets } = unpacked.archive;
      if (!importedDocument || typeof importedDocument !== "object") {
        editor?.notify?.("Import failed: missing document.json");
        return;
      }
      const doc = importedDocument as Document;
      const valid = validateStrict(doc);
      if (!valid.ok) {
        editor?.notify?.(`Import failed: invalid document (${valid.error.message})`);
        return;
      }
      if (!assetPersistence) {
        editor?.notify?.("Asset persistence unavailable; cannot store imported assets.");
        return;
      }
      const savedAssets: LoadedAsset[] = [];
      for (const [sha256, bytes] of Object.entries(importedAssets)) {
        const manifestEntry = manifest.assets[sha256];
        const mimeType = manifestEntry?.mime_type ?? "image/svg+xml";
        const width = manifestEntry?.dimensions?.width ?? null;
        const height = manifestEntry?.dimensions?.height ?? null;
        const saved = await assetPersistence.save({ bytes, sha256, mimeType, width, height });
        if (saved.ok) savedAssets.push(saved.value);
        else editor?.notify?.(`Failed to store asset ${sha256.slice(0, 8)}: ${assetErrorText(saved.error)}`);
      }
      onImportLhproj?.(doc, savedAssets);
      editor?.notify?.(`Imported .lhproj: ${doc.manifest.title} (${savedAssets.length} assets)`);
      return;
    }
    const sha256 = await sha256Hex(data);
    if (assetPersistence) {
      assetEpoch.current += 1;
      const mimeType = kind === "svg" ? "image/svg+xml" : kind === "png" ? "image/png" : "image/jpeg";
      const saved = await assetPersistence.save({ bytes: data, sha256, mimeType });
      if (!saved.ok) {
        notifyAsset.current?.(assetErrorText(saved.error));
        return;
      }
      const entry = panelAsset(saved.value);
      rememberAsset(entry, saved.value.bytes);
      placeAsset(entry);
      return;
    }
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

  const handleExportLhproj = React.useCallback(async () => {
    if (!document || !assetPersistence) return;
    const loadResult = await assetPersistence.load();
    if (!loadResult.ok) {
      editor?.notify?.(`Failed to load assets for export: ${assetErrorText(loadResult.error)}`);
      return;
    }
    const assetBytesMap: Record<string, Uint8Array> = {};
    const manifest: AssetManifest = { assets: {} };
    for (const asset of loadResult.value.assets) {
      assetBytesMap[asset.sha256] = asset.bytes;
      manifest.assets[asset.sha256] = {
        sha256: asset.sha256,
        mime_type: asset.mimeType,
        byte_size: asset.byteSize,
        dimensions: { width: asset.width ?? 0, height: asset.height ?? 0 },
        license: asset.license ?? undefined,
        source: asset.source ?? undefined,
      };
    }
    const packed = packArchive({
      document,
      assets: assetBytesMap,
      manifest,
    });
    if (!packed.ok || !packed.archive) {
      editor?.notify?.(`Export failed: ${packed.errors.join(", ")}`);
      return;
    }
    const encoder = new TextEncoder();
    const entries: { name: string; data: Uint8Array }[] = [
      { name: "manifest.json", data: encoder.encode(JSON.stringify(manifest, null, 2)) },
      { name: "document.json", data: encoder.encode(JSON.stringify(document)) },
      ...Object.entries(assetBytesMap).map(([sha, data]) => ({
        name: `assets/${sha}`,
        data,
      })),
    ];
    // Create a simple archive format (concatenated entries with length prefixes)
    // For a real .lhproj, we'd use a proper zip library, but this matches the unpackArchive format
    let totalSize = 0;
    for (const entry of entries) totalSize += entry.data.length + entry.name.length + 8;
    const archiveBytes = new Uint8Array(totalSize);
    let offset = 0;
    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const nameLen = new DataView(new ArrayBuffer(4));
      nameLen.setUint32(0, nameBytes.length, true);
      archiveBytes.set(new Uint8Array(nameLen.buffer), offset);
      offset += 4;
      archiveBytes.set(nameBytes, offset);
      offset += nameBytes.length;
      const dataLen = new DataView(new ArrayBuffer(4));
      dataLen.setUint32(0, entry.data.length, true);
      archiveBytes.set(new Uint8Array(dataLen.buffer), offset);
      offset += 4;
      archiveBytes.set(entry.data, offset);
      offset += entry.data.length;
    }
    const url = URL.createObjectURL(new Blob([archiveBytes], { type: "application/octet-stream" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${document.manifest.title.replace(/[^a-z0-9]/gi, "_")}.lhproj`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    editor?.notify?.("Exported .lhproj archive");
  }, [document, assetPersistence, editor]);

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
    if (!assetPersistence) return;
    const ticket = ++assetEpoch.current;
    let cancelled = false;
    void assetPersistence.load().then((result) => {
      if (cancelled || ticket !== assetEpoch.current) return;
      if (!result.ok) {
        notifyAsset.current?.(assetErrorText(result.error));
        return;
      }
      const next = result.value.assets.map((asset) => panelAsset(asset));
      const bytes: Record<string, Uint8Array> = {};
      for (const asset of result.value.assets) bytes[asset.sha256] = asset.bytes;
      setAssets(next);
      setAssetBytes(bytes);
      if (result.value.rejected.length > 0) {
        notifyAsset.current?.(
          `Odrzucono ${result.value.rejected.length} uszkodzonych zasobów. Poprawne pliki zostały wczytane.`,
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [assetPersistence]);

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
      onCommand={onCommand}
      onPreview={onPreview}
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
            onOpenCopyProject={onOpenCopyProject}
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
            <Button
              variant="ghost"
              size="compact"
              onClick={() => setImportOpen(true)}
              aria-label="Import"
              title="Import"
            >
              Import
            </Button>
            <Button
              variant="ghost"
              size="compact"
              onClick={() => setAssetPanelOpen(true)}
              aria-label="Assets"
              title="Assets"
            >
              Assets
            </Button>
            <Button
              variant="ghost"
              size="compact"
              onClick={handleExportLhproj}
              aria-label="Export .lhproj"
              title="Export .lhproj"
            >
              Export
            </Button>
            <Button
              variant="ghost"
              size="compact"
              aria-pressed={previewWidthState === 320}
              onClick={() => setPreviewWidthState(320)}
            >
              320
            </Button>
            <Button
              variant="ghost"
              size="compact"
              aria-pressed={previewWidthState === 390}
              onClick={() => setPreviewWidthState(390)}
            >
              390
            </Button>
            <Button
              variant="ghost"
              size="compact"
              aria-pressed={previewWidthState === 768}
              onClick={() => setPreviewWidthState(768)}
            >
              768
            </Button>
            <Button
              variant="ghost"
              size="compact"
              aria-pressed={previewWidthState === 1440}
              onClick={() => setPreviewWidthState(1440)}
            >
              1440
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
        previewWidth={previewWidthState}
        onPreviewWidthChange={setPreviewWidthState}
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
              onCommand={onCommand}
              onPreview={onPreview}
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
          void (async () => {
            if (assetPersistence) {
              assetEpoch.current += 1;
              const removed = await assetPersistence.remove(sha256);
              if (!removed.ok) {
                notifyAsset.current?.(assetErrorText(removed.error));
                return;
              }
            }
            setAssetBytes((prev) => {
              const next = { ...prev };
              delete next[sha256];
              return next;
            });
            setAssets((prev) => prev.filter((item) => item.sha256 !== sha256));
          })();
        }}
      />
    </div>
  );
};

function assetErrorText(error: StorageError): string {
  switch (error.code) {
    case "VALIDATION":
    case "SECURITY_VIOLATION":
      return "Nieprawidłowy plik zasobu. Nic nie zostało zapisane.";
    case "QUOTA_EXCEEDED":
      return "Przekroczono limit magazynu lokalnego. Zasób nie został zapisany.";
    case "TAB_CONFLICT":
      return "Inna karta zmieniła ten projekt. Odśwież stronę przed zmianą zasobów.";
    case "REVISION_CONFLICT":
      return "Wersja projektu jest nieaktualna. Odśwież stronę przed zmianą zasobów.";
    case "NOT_FOUND":
      return "Projekt albo zasób nie jest już dostępny.";
    case "TRANSACTION_ABORTED":
      return "Zapis zasobu został przerwany. Poprzedni stan został zachowany.";
    default:
      return "Nie udało się zapisać zasobu w lokalnej bazie.";
  }
}
