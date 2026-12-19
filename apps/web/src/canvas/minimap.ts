import type { Page } from "@layouthero/core";
import { clampZoom, unionBounds } from "./camera.ts";
import type { Camera, Rect, SceneBox } from "./types.ts";

export interface MinimapModel {
  width: number;
  height: number;
  worldBounds: Rect;
  scale: number;
  frameRects: Array<{ id: string; name: string; rect: Rect }>;
  viewportRect: Rect;
  worldToMap: (wx: number, wy: number) => { x: number; y: number };
  mapToWorld: (mx: number, my: number) => { x: number; y: number };
}

/**
 * Build the minimap transform from visible root boxes. Returns null for an
 * empty page or a degenerate viewport, so navigation can hide without
 * dividing by zero.
 */
export function minimapModel(input: {
  page: Page;
  sceneNodes: readonly SceneBox[] | null;
  camera: Camera;
  viewSize: { width: number; height: number };
  width: number;
  height: number;
  padding?: number;
}): MinimapModel | null {
  const { page, sceneNodes, camera, viewSize, width, height } = input;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (page.ordered_root_ids.length === 0) return null;
  const padding = input.padding ?? 6;
  const sceneById = new Map((sceneNodes ?? []).map((node) => [node.id, node]));
  const nodeById = new Map(page.nodes.map((node) => [node.id.value, node]));
  const roots: Array<{ id: string; name: string; box: Rect }> = [];
  for (const root of page.ordered_root_ids) {
    const node = nodeById.get(root.value);
    if (!node) continue;
    const scene = sceneById.get(root.value);
    const box = scene
      ? { x: scene.x, y: scene.y, width: scene.width, height: scene.height }
      : node.geometry;
    const rect = { x: box.x, y: box.y, width: box.width, height: box.height };
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) continue;
    if (rect.width <= 0 || rect.height <= 0) continue;
    roots.push({ id: root.value, name: node.name, box: rect });
  }
  if (roots.length === 0) return null;
  const worldBounds = unionBounds(roots.map((item) => item.box));
  if (!worldBounds || worldBounds.width <= 0 || worldBounds.height <= 0) return null;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;
  if (innerWidth <= 0 || innerHeight <= 0) return null;
  const scale = Math.min(innerWidth / worldBounds.width, innerHeight / worldBounds.height);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const offsetX = padding + (innerWidth - worldBounds.width * scale) / 2 - worldBounds.x * scale;
  const offsetY = padding + (innerHeight - worldBounds.height * scale) / 2 - worldBounds.y * scale;
  const worldToMap = (wx: number, wy: number) => ({
    x: wx * scale + offsetX,
    y: wy * scale + offsetY,
  });
  const mapToWorld = (mx: number, my: number) => ({
    x: (mx - offsetX) / scale,
    y: (my - offsetY) / scale,
  });

  const zoom = clampZoom(camera.zoom);
  const viewWidth = viewSize.width > 0 ? viewSize.width / zoom : 0;
  const viewHeight = viewSize.height > 0 ? viewSize.height / zoom : 0;
  const topLeft = worldToMap(camera.x, camera.y);
  const viewportRect: Rect = {
    x: topLeft.x,
    y: topLeft.y,
    width: viewWidth * scale,
    height: viewHeight * scale,
  };
  const frameRects = roots.map((item) => {
    const topLeftFrame = worldToMap(item.box.x, item.box.y);
    return {
      id: item.id,
      name: item.name,
      rect: {
        x: topLeftFrame.x,
        y: topLeftFrame.y,
        width: item.box.width * scale,
        height: item.box.height * scale,
      },
    };
  });
  return {
    width,
    height,
    worldBounds,
    scale,
    frameRects,
    viewportRect,
    worldToMap,
    mapToWorld,
  };
}
