import type { Node, Page } from "@layouthero/core";
import type { SceneBox } from "./types.ts";

export interface CanvasImageLayer {
  nodeId: string;
  name: string;
  sha256: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Visible image layers on a page with their projected layout box. The Rust shape
 * pass reports image nodes as unpainted, so the UI asset pass paints them from
 * the project's hashed asset bytes.
 */
export function collectImageLayers(
  page: Page,
  sceneNodes: readonly SceneBox[] | null,
): CanvasImageLayer[] {
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const sceneById = new Map((sceneNodes ?? []).map((node) => [node.id, node]));
  const visibleCache = new Map<string, boolean>();

  const isVisible = (node: Node): boolean => {
    const cached = visibleCache.get(node.id.value);
    if (cached !== undefined) return cached;
    const seen = new Set<string>();
    let current: Node | undefined = node;
    let visible = true;
    while (current) {
      if (seen.has(current.id.value)) break;
      seen.add(current.id.value);
      if (!current.visible) {
        visible = false;
        break;
      }
      current = current.parent_id ? byId.get(current.parent_id.value) : undefined;
    }
    visibleCache.set(node.id.value, visible);
    return visible;
  };

  const layers: CanvasImageLayer[] = [];
  const walk = (id: string) => {
    const node = byId.get(id);
    if (!node) return;
    if (node.kind === "image" && node.asset_ref && isVisible(node)) {
      const box = sceneById.get(node.id.value) ?? node.geometry;
      layers.push({
        nodeId: node.id.value,
        name: node.name,
        sha256: node.asset_ref,
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      });
    }
    for (const child of node.children) walk(child.value);
  };
  for (const root of page.ordered_root_ids) walk(root.value);
  return layers;
}

export function assetDataUrl(mimeType: string, bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(url);
  if (cached) return cached;
  const pending = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
  imageCache.set(url, pending);
  return pending;
}

/**
 * Paint resolved image layers over the renderer's RGBA scene. `assetUrls` maps a
 * SHA-256 to a data URL created from the stored project asset (SVG is sanitized
 * before storage and rendered through <img>/drawImage, never inline markup).
 */
export async function drawImageLayers(
  context: CanvasRenderingContext2D,
  layers: readonly CanvasImageLayer[],
  assetUrls: Readonly<Record<string, string>>,
  isCancelled: () => boolean,
): Promise<void> {
  if (layers.length === 0) return;
  for (const layer of layers) {
    if (isCancelled()) return;
    const url = assetUrls[layer.sha256];
    if (!url) continue;
    const image = await loadImage(url);
    if (isCancelled()) return;
    if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) continue;
    context.drawImage(image, layer.x, layer.y, layer.width, layer.height);
  }
}

function bytesToDataUrl(mimeType: string, bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Compose a raster thumbnail from the renderer's PNG and resolved image layers.
 * Returns null when a 2D canvas or image decoding is unavailable (for example
 * in jsdom unit tests), so callers can keep the plain renderer PNG fallback.
 */
export async function composeSceneThumbnail(input: {
  width: number;
  height: number;
  png: Uint8Array;
  page: Page;
  sceneNodes: readonly SceneBox[];
  assetUrls: Readonly<Record<string, string>>;
}): Promise<{ src: string; width: number; height: number } | null> {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return null;
  const layers = collectImageLayers(input.page, input.sceneNodes);
  if (!layers.some((layer) => Boolean(input.assetUrls[layer.sha256]))) return null;
  const canvas = document.createElement("canvas");
  canvas.width = input.width;
  canvas.height = input.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const base = await loadImage(bytesToDataUrl("image/png", input.png));
  if (!base) return null;
  context.drawImage(base, 0, 0, input.width, input.height);
  await drawImageLayers(context, layers, input.assetUrls, () => false);
  return { src: canvas.toDataURL("image/png"), width: input.width, height: input.height };
}

export interface AssetImageCacheStats {
  entries: number;
  /** Promises still holding a decoded image. Equals `entries` while the cache owns them. */
  activeRefs: number;
}

export function getAssetImageCacheStats(): AssetImageCacheStats {
  return { entries: imageCache.size, activeRefs: imageCache.size };
}

/**
 * Drop decoded bitmaps for the given asset URLs. Used when a project viewport
 * closes so the next open does not retain the previous images (PF16).
 */
export function releaseAssetImages(urls: readonly string[]): number {
  let released = 0;
  for (const url of urls) {
    const pending = imageCache.get(url);
    if (!pending) continue;
    imageCache.delete(url);
    released += 1;
    void pending.then((image) => {
      if (image) image.src = "";
    });
  }
  return released;
}

/** Test-only hook to clear decoded image cache between cases. */
export function clearAssetImageCache(): void {
  imageCache.clear();
}
