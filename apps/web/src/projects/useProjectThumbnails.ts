import * as React from "react";
import type { Document, Page } from "@layouthero/core";
import type { RustRenderer } from "@layouthero/renderer";
import { surfaceForPage } from "../canvas/surface.ts";
import { assetDataUrl, composeSceneThumbnail } from "../canvas/assetLayers.ts";
import { loadCanvasRenderer } from "../canvas/wasmArtifact.ts";
import type {
  IndexedDbCheckpointRepository,
  LoadedProject,
  ProjectSummary,
} from "../storage/index.ts";

export const MAX_THUMBNAIL_SURFACE_DIMENSION = 2048;
export const MAX_THUMBNAIL_PIXELS = 2_500_000;
export const MAX_THUMBNAIL_PNG_BYTES = 4 * 1024 * 1024;

export type ProjectThumbnailUnavailableReason =
  | "empty"
  | "too-large"
  | "too-heavy"
  | "renderer-unavailable"
  | "render-failed"
  | "read-failed"
  | "stale";

export type ProjectThumbnailState =
  | { status: "loading" }
  | {
      status: "ready";
      src: string;
      width: number;
      height: number;
    }
  | {
      status: "unavailable";
      reason: ProjectThumbnailUnavailableReason;
      message: string;
    };

export type ProjectThumbnailSummary = Pick<
  ProjectSummary,
  "projectId" | "documentId" | "title" | "revision" | "documentRevision"
>;

export type ThumbnailRendererLoader = (signal?: AbortSignal) => Promise<RustRenderer>;
export type ThumbnailRepository = Pick<IndexedDbCheckpointRepository, "open"> &
  Partial<Pick<IndexedDbCheckpointRepository, "listProjectAssets">>;

/**
 * Stable cache/preview identity for a durable project record.
 * A rename or edit increments the stored revisions, so the old preview key no
 * longer matches any displayed card and can never be reused as the new preview.
 */
export function projectThumbnailKey(
  summary: Pick<ProjectThumbnailSummary, "projectId" | "documentId" | "revision" | "documentRevision">,
): string {
  return `${summary.projectId}:${summary.documentId}:${summary.revision}:${summary.documentRevision}`;
}

export function matchesDurableSummary(
  summary: ProjectThumbnailSummary,
  opened: Pick<LoadedProject, "projectId" | "documentId" | "revision" | "documentRevision" | "document">,
): boolean {
  const manifest = opened.document.manifest;
  return (
    opened.projectId === summary.projectId &&
    opened.documentId === summary.documentId &&
    opened.revision === summary.revision &&
    opened.documentRevision === summary.documentRevision &&
    manifest.project_id.value === summary.projectId &&
    manifest.document_id.value === summary.documentId &&
    manifest.revision === summary.documentRevision
  );
}

export function pngBytesToDataUrl(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

function unavailable(
  reason: ProjectThumbnailUnavailableReason,
  message: string,
): ProjectThumbnailState {
  return { status: "unavailable", reason, message };
}

function firstPageDocument(document: Document, page: Page): Document {
  if (document.manifest.pages.length === 1) return document;
  return {
    ...document,
    manifest: {
      ...document.manifest,
      pages: [page],
    },
  };
}

function surfaceLimitError(width: number, height: number): string | null {
  if (width > MAX_THUMBNAIL_SURFACE_DIMENSION || height > MAX_THUMBNAIL_SURFACE_DIMENSION) {
    return `Pierwsza strona ${width}×${height} przekracza limit ${MAX_THUMBNAIL_SURFACE_DIMENSION} px dla miniatury.`;
  }
  if (width * height > MAX_THUMBNAIL_PIXELS) {
    return `Pierwsza strona ${width}×${height} przekracza limit ${MAX_THUMBNAIL_PIXELS} pikseli dla miniatury.`;
  }
  return null;
}

export interface UseProjectThumbnailsOptions {
  repository: ThumbnailRepository;
  summaries: readonly ProjectSummary[];
  loadRenderer?: ThumbnailRendererLoader;
  maxSurfaceDimension?: number;
  maxPixels?: number;
}

/**
 * Render first-page previews from durable IndexedDB documents with the real
 * browser WASM renderer. Work runs sequentially, stale async results are
 * dropped by key/generation, and the shared renderer is disposed on unmount.
 */
export function useProjectThumbnails({
  repository,
  summaries,
  loadRenderer = loadCanvasRenderer,
  maxSurfaceDimension = MAX_THUMBNAIL_SURFACE_DIMENSION,
  maxPixels = MAX_THUMBNAIL_PIXELS,
}: UseProjectThumbnailsOptions): Record<string, ProjectThumbnailState> {
  const [thumbnails, setThumbnails] = React.useState<Record<string, ProjectThumbnailState>>({});
  const cacheRef = React.useRef(new Map<string, ProjectThumbnailState>());
  const generationRef = React.useRef(0);
  const mountedRef = React.useRef(false);
  const rendererEpochRef = React.useRef(0);
  const abortRef = React.useRef<AbortController | null>(null);
  const rendererRef = React.useRef<RustRenderer | null>(null);
  const rendererPromiseRef = React.useRef<Promise<RustRenderer> | null>(null);

  const ensureRenderer = React.useCallback((): Promise<RustRenderer> => {
    if (rendererRef.current) return Promise.resolve(rendererRef.current);
    if (rendererPromiseRef.current) return rendererPromiseRef.current;

    const epoch = rendererEpochRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const promise = loadRenderer(controller.signal).then((renderer) => {
      if (!mountedRef.current || rendererEpochRef.current !== epoch) {
        renderer.dispose();
        throw new Error("Renderer thumbnail load was cancelled.");
      }
      rendererRef.current = renderer;
      return renderer;
    });
    rendererPromiseRef.current = promise;
    void promise.catch(() => {
      if (rendererPromiseRef.current === promise) rendererPromiseRef.current = null;
    });
    return promise;
  }, [loadRenderer]);

  React.useEffect(() => {
    mountedRef.current = true;
    rendererEpochRef.current += 1;
    return () => {
      mountedRef.current = false;
      rendererEpochRef.current += 1;
      generationRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      rendererRef.current?.dispose();
      rendererRef.current = null;
      rendererPromiseRef.current = null;
    };
  }, [loadRenderer]);

  const summarySignature = summaries.map(projectThumbnailKey).join("|");

  React.useEffect(() => {
    const generation = ++generationRef.current;
    let cancelled = false;
    const currentKeys = new Set(summaries.map(projectThumbnailKey));

    for (const key of [...cacheRef.current.keys()]) {
      if (!currentKeys.has(key)) cacheRef.current.delete(key);
    }

    const nextState: Record<string, ProjectThumbnailState> = {};
    const pending: ProjectSummary[] = [];
    for (const summary of summaries) {
      const key = projectThumbnailKey(summary);
      const cached = cacheRef.current.get(key);
      if (cached) {
        nextState[key] = cached;
      } else {
        nextState[key] = { status: "loading" };
        pending.push(summary);
      }
    }
    setThumbnails(nextState);

    if (pending.length === 0) {
      return () => {
        cancelled = true;
        if (generationRef.current === generation) generationRef.current += 1;
      };
    }

    const isCurrent = () => !cancelled && generationRef.current === generation;

    const commit = (summary: ProjectSummary, state: ProjectThumbnailState) => {
      const key = projectThumbnailKey(summary);
      if (!isCurrent() || !currentKeys.has(key)) return;
      cacheRef.current.set(key, state);
      setThumbnails((previous) => ({ ...previous, [key]: state }));
    };

    void (async () => {
      for (let index = 0; index < pending.length; index += 1) {
        if (!isCurrent()) return;
        const summary = pending[index]!;
        let openedResult;
        try {
          openedResult = await repository.open(summary.projectId);
        } catch {
          if (!isCurrent()) return;
          commit(summary, unavailable("read-failed", "Nie udało się odczytać zapisanego projektu."));
          continue;
        }
        if (!isCurrent()) return;
        if (!openedResult.ok) {
          commit(
            summary,
            unavailable(
              "read-failed",
              openedResult.error.code === "NOT_FOUND"
                ? "Projekt nie jest już dostępny w lokalnym magazynie."
                : "Nie udało się odczytać zapisanego projektu.",
            ),
          );
          continue;
        }
        const opened = openedResult.value;
        if (!matchesDurableSummary(summary, opened)) {
          commit(
            summary,
            unavailable("stale", "Projekt zmienił się od wczytania listy. Odśwież listę."),
          );
          continue;
        }

        const page = opened.document.manifest.pages[0];
        if (!page) {
          commit(summary, unavailable("empty", "Projekt nie ma pierwszej strony."));
          continue;
        }
        if (page.ordered_root_ids.length === 0) {
          commit(summary, unavailable("empty", "Pierwsza strona projektu jest pusta."));
          continue;
        }

        const surface = surfaceForPage(page);
        if (!surface.ok) {
          commit(summary, unavailable("too-large", surface.error));
          continue;
        }
        const limitError = surfaceLimitError(surface.width, surface.height);
        if (limitError) {
          commit(summary, unavailable("too-large", limitError));
          continue;
        }
        if (
          surface.width > maxSurfaceDimension ||
          surface.height > maxSurfaceDimension ||
          surface.width * surface.height > maxPixels
        ) {
          commit(
            summary,
            unavailable(
              "too-large",
              `Pierwsza strona ${surface.width}×${surface.height} przekracza skonfigurowany limit miniatury.`,
            ),
          );
          continue;
        }

        let renderer: RustRenderer;
        try {
          renderer = await ensureRenderer();
        } catch {
          if (!isCurrent()) return;
          for (let rest = index; rest < pending.length; rest += 1) {
            if (!isCurrent()) return;
            commit(
              pending[rest]!,
              unavailable(
                "renderer-unavailable",
                "Renderer WASM jest niedostępny. Miniatura nie została wygenerowana.",
              ),
            );
          }
          return;
        }
        if (!isCurrent()) return;

        let scene;
        try {
          scene = renderer.projectShapes(
            firstPageDocument(opened.document, page),
            surface.width,
            surface.height,
          );
        } catch {
          if (!isCurrent()) return;
          commit(summary, unavailable("render-failed", "Nie udało się wyrenderować pierwszej strony."));
          continue;
        }
        if (!isCurrent()) return;
        if (
          scene.width !== surface.width ||
          scene.height !== surface.height ||
          scene.png.byteLength === 0
        ) {
          commit(summary, unavailable("render-failed", "Renderer zwrócił niepełny obraz podglądu."));
          continue;
        }
        if (scene.png.byteLength > MAX_THUMBNAIL_PNG_BYTES) {
          commit(summary, unavailable("too-heavy", "Obraz podglądu przekracza limit rozmiaru."));
          continue;
        }
        let thumbnail: ProjectThumbnailState = {
          status: "ready",
          src: pngBytesToDataUrl(scene.png),
          width: scene.width,
          height: scene.height,
        };
        const hasImageRefs = page.nodes.some(
          (node) => node.kind === "image" && Boolean(node.asset_ref),
        );
        if (hasImageRefs && repository.listProjectAssets) {
          const listed = await repository.listProjectAssets(summary.projectId);
          if (!isCurrent()) return;
          if (listed.ok) {
            const assetUrls: Record<string, string> = {};
            for (const asset of listed.value.assets) {
              assetUrls[asset.sha256] = assetDataUrl(asset.mimeType, asset.bytes);
            }
            const composed = await composeSceneThumbnail({
              width: scene.width,
              height: scene.height,
              png: scene.png,
              page,
              sceneNodes: scene.nodes,
              assetUrls,
            });
            if (!isCurrent()) return;
            if (composed) {
              thumbnail = { status: "ready", ...composed };
            }
          }
        }
        commit(summary, thumbnail);
      }
    })();

    return () => {
      cancelled = true;
      if (generationRef.current === generation) generationRef.current += 1;
    };
    // The signature keeps inline summary arrays stable when only card titles or
    // parent render state change; a new identity/revision always creates a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensureRenderer, loadRenderer, maxPixels, maxSurfaceDimension, repository, summarySignature]);

  return thumbnails;
}
