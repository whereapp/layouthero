import * as React from "react";
import {
  effectiveArtworkTheme,
  type ApplyResult,
  type CommandResult,
  type Document,
  type Node,
  type PreviewResult,
  createId,
  MAX_ASSET_BYTES,
  MAX_COORDINATE,
  parseId,
  sanitizeSvg,
  sha256Hex,
  validateImage,
  packArchive,
  unpackArchiveBytes,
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
import { BatchRenameDialog } from "../canvas/BatchRenameDialog.tsx";
import { FindReplaceDialog } from "../canvas/FindReplaceDialog.tsx";
import { setArtworkThemeCommand } from "../canvas/tokenCommand.ts";
import { updateNodeCommand } from "../canvas/nodeCommand.ts";
import type { CanvasBatch, CanvasTool, SceneBox } from "../canvas/types.ts";
import type { RustRenderer } from "@layouthero/renderer";
import { EditorChrome } from "../editor/EditorChrome.tsx";
import { ViewErrorBoundary, ViewFaultProbe } from "../components/ViewErrorBoundary";
import { hasAnySafeMode } from "../components/viewSafeMode.ts";
import { useEditorClipboard } from "../editor/useClipboard.tsx";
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

export interface LhprojImportSummary {
  archiveBytes: Uint8Array;
  title: string;
  assetCount: number;
  document: Document;
}

export interface DesignProps {
  document?: Document;
  pageId?: string;
  initialSelection?: string[];
  onCommand?: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onPreview?: (batch: CanvasBatch) => CommandResult<PreviewResult>;
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>;
  editor?: EditorSession;
  previewWidth?: number;
  assetPersistence?: DesignAssetPersistence;
  onImportLhproj?: (summary: LhprojImportSummary) => Promise<void> | void;
  onOpenCopyProject?: (projectId: string, pageId: string) => void;
  onDownloadRecovery?: () => Promise<boolean>;
}

export const Design: React.FC<DesignProps> = ({
  document,
  pageId,
  initialSelection,
  onCommand,
  onPreview,
  loadRenderer,
  editor,
  previewWidth = 1440,
  assetPersistence,
  onImportLhproj,
  onOpenCopyProject,
  onDownloadRecovery,
}) => {
  const [activePanel, setActivePanel] = React.useState<Panel | null>(null);
  const [safeMode, setSafeMode] = React.useState(() => hasAnySafeMode());
  const handleSafeMode = React.useCallback(() => setSafeMode(true), []);
  const handleExitSafeMode = React.useCallback(() => setSafeMode(hasAnySafeMode()), []);
  const [leftTab, setLeftTab] = React.useState<LeftTab>("layers");
  const [tool, setTool] = React.useState<CanvasTool>("select");
  const [selection, setSelection] = React.useState<string[]>(() => {
    if (!initialSelection || initialSelection.length === 0 || !document || !pageId) return [];
    const page = document.manifest.pages.find((entry) => entry.id.value === pageId);
    if (!page) return [];
    const known = new Set(page.nodes.map((node) => node.id.value));
    return initialSelection.filter((id) => known.has(id));
  });
  const [importOpen, setImportOpen] = React.useState(false);
  const [assetPanelOpen, setAssetPanelOpen] = React.useState(false);
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [findOpen, setFindOpen] = React.useState(false);
  const [editNotice, setEditNotice] = React.useState<string | null>(null);
  const [previewWidthState, setPreviewWidthState] = React.useState(previewWidth);
  const [assets, setAssets] = React.useState<Asset[]>([]);
  const [assetBytes, setAssetBytes] = React.useState<Record<string, Uint8Array>>({});
  const [assetsLoaded, setAssetsLoaded] = React.useState(assetPersistence === undefined);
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

  const assetUrls = React.useMemo(() => {
    const urls: Record<string, string> = {};
    for (const asset of assets) urls[asset.sha256] = asset.url;
    return urls;
  }, [assets]);

  const handleReattachAsset = async (
    nodeId: string,
    file: File,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!document || !pageId) return { ok: false, error: "Brak aktywnej strony." };
    const lower = file.name.toLowerCase();
    const kind: ImportFileKind = lower.endsWith(".svg")
      ? "svg"
      : lower.endsWith(".png")
        ? "png"
        : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
          ? "jpeg"
          : "unknown";
    if (kind === "unknown") {
      return { ok: false, error: "Obsługiwane są pliki SVG, PNG i JPEG." };
    }
    let data = new Uint8Array(await file.arrayBuffer());
    if (data.length > MAX_ASSET_BYTES) {
      return { ok: false, error: `Plik jest zbyt duży (limit ${MAX_ASSET_BYTES} B).` };
    }
    let width: number | undefined;
    let height: number | undefined;
    if (kind === "svg") {
      const text = new TextDecoder().decode(data);
      if (!/<svg[\s>]/i.test(text)) {
        return { ok: false, error: "Nieprawidłowy SVG: brak elementu <svg>." };
      }
      const sanitized = sanitizeSvg(text);
      const unsupported = sanitized.diagnostics.find((item) => item.severity === "unsupported");
      if (unsupported) return { ok: false, error: unsupported.message };
      if (!sanitized.svg) return { ok: false, error: "Nie udało się zabezpieczyć SVG." };
      data = new TextEncoder().encode(sanitized.svg);
    } else {
      const checked = validateImage(data);
      if (!checked.ok) {
        return { ok: false, error: checked.errors.join(" ") || "Nieprawidłowy obraz." };
      }
      width = checked.info?.width;
      height = checked.info?.height;
    }
    const sha256 = await sha256Hex(data);
    const mimeType = kind === "svg" ? "image/svg+xml" : kind === "png" ? "image/png" : "image/jpeg";
    let entry: Asset;
    if (assetPersistence) {
      assetEpoch.current += 1;
      const saved = await assetPersistence.save({ bytes: data, sha256, mimeType });
      if (!saved.ok) return { ok: false, error: assetErrorText(saved.error) };
      entry = panelAsset(saved.value);
      rememberAsset(entry, saved.value.bytes);
    } else {
      entry = {
        id: `asset-${sha256.slice(0, 8)}`,
        sha256,
        mime_type: mimeType,
        byte_size: data.length,
        width,
        height,
        url: dataUrlFor(kind, data),
      };
      setAssetBytes((prev) => ({ ...prev, [sha256]: data }));
      setAssets((prev) =>
        prev.some((item) => item.sha256 === sha256) ? prev : [...prev, entry],
      );
    }
    const built = updateNodeCommand({
      document,
      pageId,
      id: nodeId,
      patch: { asset_ref: sha256 },
    });
    if (!built.ok) return { ok: false, error: built.message };
    if (onPreview) {
      const preview = onPreview(built.batch);
      if (!preview.ok) return { ok: false, error: preview.error.message };
    }
    if (!onCommand) return { ok: false, error: "Brak połączenia z edytorem dokumentu." };
    const applied = onCommand(built.batch);
    if (!applied.ok) return { ok: false, error: applied.error.message };
    return { ok: true };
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
      const unpacked = await unpackArchiveBytes(rawData);
      if (!unpacked.ok || !unpacked.archive) {
        if (unpacked.newerFormat) {
          editor?.notify?.(`Import failed: ${unpacked.newerFormat.message}`);
        } else {
          editor?.notify?.(`Import failed: ${unpacked.errors.join(", ")}`);
        }
        return;
      }
      if (!unpacked.archive.document || typeof unpacked.archive.document !== "object") {
        editor?.notify?.("Import failed: missing document.json");
        return;
      }
      const doc = unpacked.archive.document as Document;
      const valid = validateStrict(doc);
      if (!valid.ok) {
        editor?.notify?.(`Import failed: invalid document (${valid.error.message})`);
        return;
      }
      if (!onImportLhproj) {
        editor?.notify?.("Import .lhproj requires a project target.");
        return;
      }
      await onImportLhproj({
        archiveBytes: rawData,
        title: valid.value.manifest.title,
        assetCount: Object.keys(unpacked.archive.assets).length,
        document: valid.value,
      });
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
    const packed = await packArchive({
      document,
      assets: assetBytesMap,
      manifest,
    });
    if (!packed.ok || !packed.archive || !packed.bytes) {
      editor?.notify?.(`Export failed: ${packed.errors.join(", ")}`);
      return;
    }
    const archiveBytes = new Uint8Array(packed.bytes.byteLength);
    archiveBytes.set(packed.bytes);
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
    if (!assetPersistence) {
      setAssetsLoaded(true);
      return;
    }
    setAssetsLoaded(false);
    const ticket = ++assetEpoch.current;
    let cancelled = false;
    void assetPersistence.load().then((result) => {
      if (cancelled || ticket !== assetEpoch.current) return;
      setAssetsLoaded(true);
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

  const clipboard = useEditorClipboard({
    document,
    pageId,
    selection,
    setSelection,
    onCommand,
    canEdit,
    notify: (message) => editor?.notify?.(message),
    assets,
    assetBytes,
    assetPersistence,
    rememberAsset,
  });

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
      {safeMode ? (
        <p className="lh-projects-banner" role="status" data-testid="safe-mode-banner">
          Tryb bezpieczny: rozszerzone panele są wyłączone. Dokument i niezapisane zmiany pozostają w edytorze;
          pobierz kopię odzyskiwania z panelu błędu.
        </p>
      ) : null}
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
            clipboard={clipboard.actions}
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
              onClick={() => setRenameOpen(true)}
              aria-label="Batch rename"
              title="Batch rename layers"
            >
              Rename…
            </Button>
            <Button
              variant="ghost"
              size="compact"
              onClick={() => setFindOpen(true)}
              aria-label="Find and replace"
              title="Find and replace in names and text"
            >
              Find & replace…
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
              aria-selected={leftTab === "layers" || safeMode}
              className={`lh-design-panel-tab ${leftTab === "layers" || safeMode ? "lh-design-panel-tab--active" : ""}`}
              onClick={() => setLeftTab("layers")}
            >
              Layers
            </button>
            {!safeMode ? (
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === "library"}
                className={`lh-design-panel-tab ${leftTab === "library" ? "lh-design-panel-tab--active" : ""}`}
                onClick={() => setLeftTab("library")}
              >
                Library
              </button>
            ) : null}
          </div>
          {leftTab === "layers" || safeMode ? (
            <>
              <h2>{PANELS.layers.title}</h2>
              <ViewErrorBoundary
                scope="panel"
                label="Warstwy"
                onDownloadRecovery={onDownloadRecovery}
                onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
              >
                <ViewFaultProbe scope="panel" />
                {tree ?? <p>{PANELS.layers.description}</p>}
              </ViewErrorBoundary>
            </>
          ) : (
            <>
              <h2>{PANELS.library.title}</h2>
              <ViewErrorBoundary
                scope="panel"
                label="Biblioteka"
                onDownloadRecovery={onDownloadRecovery}
                onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
              >
                <ViewFaultProbe scope="panel" />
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
              </ViewErrorBoundary>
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
            <ViewErrorBoundary
              scope="renderer"
              label="Renderer"
              onDownloadRecovery={onDownloadRecovery}
              onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
            >
              <ViewFaultProbe scope="renderer" />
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
                assetUrls={assetUrls}
                assetsLoading={!assetsLoaded}
                onReattachAsset={handleReattachAsset}
              />
            </ViewErrorBoundary>
          )}
        </section>
        <aside className="lh-design-panel" aria-label="Inspector" tabIndex={-1}>
          <h2>{PANELS.inspector.title}</h2>
          {hasPage && onCommand ? (
            <ViewErrorBoundary
              scope="inspector"
              label="Inspektor"
              onDownloadRecovery={onDownloadRecovery}
              onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
            >
              <ViewFaultProbe scope="inspector" />
              <InspectorPanel
                document={document!}
                pageId={pageId!}
                selection={selection}
                onCommand={onCommand}
                onPreview={onPreview}
                onSelectionChange={setSelection}
                projectedNodes={projectedNodes}
              />
            </ViewErrorBoundary>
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
            <ViewErrorBoundary
              scope="panel"
              label="Warstwy"
              onDownloadRecovery={onDownloadRecovery}
              onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
            >
              <ViewFaultProbe scope="panel" />
              <LayerTree
                document={document!}
                pageId={pageId!}
                selection={selection}
                onSelectionChange={setSelection}
                onCommand={onCommand}
                onPreview={onPreview}
              />
            </ViewErrorBoundary>
          ) : activePanel === "library" && hasPage && onCommand ? (
            safeMode ? (
              <p role="status">Tryb bezpieczny: biblioteka jest wyłączona.</p>
            ) : (
              <ViewErrorBoundary
                scope="panel"
                label="Biblioteka"
                onDownloadRecovery={onDownloadRecovery}
                onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
              >
                <ViewFaultProbe scope="panel" />
                <LibraryPanel
                  document={document!}
                  pageId={pageId!}
                  selection={selection}
                  onCommand={onCommand}
                  onPreview={onPreview}
                  onSelectionChange={setSelection}
                />
              </ViewErrorBoundary>
            )
          ) : activePanel === "inspector" && hasPage && onCommand ? (
            <ViewErrorBoundary
              scope="inspector"
              label="Inspektor"
              onDownloadRecovery={onDownloadRecovery}
              onSafeMode={handleSafeMode}
                onExitSafeMode={handleExitSafeMode}
            >
              <ViewFaultProbe scope="inspector" />
              <InspectorPanel
                document={document!}
                pageId={pageId!}
                selection={selection}
                onCommand={onCommand}
                onPreview={onPreview}
                onSelectionChange={setSelection}
                projectedNodes={projectedNodes}
              />
            </ViewErrorBoundary>
          ) : (
            <p>{activePanel === "inspector" ? inspectorText : panel.description}</p>
          )}
        </Drawer>
      )}
      {canEdit && document && pageId ? (
        <>
          <BatchRenameDialog
            open={renameOpen}
            document={document}
            pageId={pageId}
            selection={selection}
            onCommand={onCommand!}
            onPreview={onPreview}
            onClose={() => setRenameOpen(false)}
            onStatus={(message) => {
              setEditNotice(message);
              editor?.notify?.(message);
            }}
          />
          <FindReplaceDialog
            open={findOpen}
            document={document}
            pageId={pageId}
            selection={selection}
            onCommand={onCommand!}
            onPreview={onPreview}
            onClose={() => setFindOpen(false)}
            onStatus={(message) => {
              setEditNotice(message);
              editor?.notify?.(message);
            }}
          />
        </>
      ) : null}
      {editNotice ? <p className="lh-editor-note" role="status">{editNotice}</p> : null}
      {clipboard.dialog}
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
