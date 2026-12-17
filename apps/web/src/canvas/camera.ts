import type { Camera, Rect } from "./types.ts";

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(camera: Camera, sx: number, sy: number): { x: number; y: number } {
  return {
    x: camera.x + sx / camera.zoom,
    y: camera.y + sy / camera.zoom,
  };
}

export function worldToScreen(camera: Camera, wx: number, wy: number): { x: number; y: number } {
  return {
    x: (wx - camera.x) * camera.zoom,
    y: (wy - camera.y) * camera.zoom,
  };
}

/** Zoom while keeping the world point under the screen cursor fixed. */
export function zoomAtPoint(camera: Camera, sx: number, sy: number, nextZoom: number): Camera {
  const zoom = clampZoom(nextZoom);
  const world = screenToWorld(camera, sx, sy);
  return {
    zoom,
    x: world.x - sx / zoom,
    y: world.y - sy / zoom,
  };
}

/** Screen-pixel drag. Positive dx moves the artwork to the right. */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return {
    ...camera,
    x: camera.x - dx / camera.zoom,
    y: camera.y - dy / camera.zoom,
  };
}

export function fitBounds(
  view: { width: number; height: number },
  bounds: Rect,
  padding: number,
): Camera {
  const pad = view.width <= padding * 2 || view.height <= padding * 2 ? 0 : padding;
  const innerW = Math.max(1, view.width - pad * 2);
  const innerH = Math.max(1, view.height - pad * 2);
  const zoom = clampZoom(Math.min(innerW / bounds.width, innerH / bounds.height));
  const worldW = view.width / zoom;
  const worldH = view.height / zoom;
  return {
    zoom,
    x: bounds.x + bounds.width / 2 - worldW / 2,
    y: bounds.y + bounds.height / 2 - worldH / 2,
  };
}

export function unionBounds(rects: readonly Rect[]): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of rects) {
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) continue;
    if (rect.width <= 0 || rect.height <= 0) continue;
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function normalizeRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Rect | null {
  if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  const width = Math.abs(x1 - x0);
  const height = Math.abs(y1 - y0);
  if (width < 1 || height < 1) return null;
  return { x, y, width, height };
}
