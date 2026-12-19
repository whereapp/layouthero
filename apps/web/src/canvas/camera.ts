import type { Camera, Rect } from "./types.ts";

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;
/** Camera translation stays inside the same coordinate range the document validates. */
export const MAX_CAMERA_COORDINATE = 1_000_000_000;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

function clampCameraAxis(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_CAMERA_COORDINATE, Math.max(-MAX_CAMERA_COORDINATE, value));
}

/** Clamp camera translation and zoom before a value is used for projection or input. */
export function clampCamera(camera: Camera): Camera {
  return {
    zoom: clampZoom(camera.zoom),
    x: clampCameraAxis(camera.x),
    y: clampCameraAxis(camera.y),
  };
}

export function isCameraClamped(camera: Camera): boolean {
  return (
    camera.x !== clampCameraAxis(camera.x) ||
    camera.y !== clampCameraAxis(camera.y) ||
    camera.zoom !== clampZoom(camera.zoom)
  );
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
  return clampCamera({
    zoom,
    x: world.x - sx / zoom,
    y: world.y - sy / zoom,
  });
}

/** Screen-pixel drag. Positive dx moves the artwork to the right. */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return clampCamera(camera);
  const zoom = clampZoom(camera.zoom);
  return clampCamera({
    zoom,
    x: camera.x - dx / zoom,
    y: camera.y - dy / zoom,
  });
}

/** Move the camera centre in world units without touching document geometry. */
export function panCameraByWorld(camera: Camera, dx: number, dy: number): Camera {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return clampCamera(camera);
  return clampCamera({
    zoom: clampZoom(camera.zoom),
    x: camera.x + dx,
    y: camera.y + dy,
  });
}

/** Put a world point at the centre of the view, keeping the current zoom. */
export function centerCameraOn(
  view: { width: number; height: number },
  worldX: number,
  worldY: number,
  zoom: number,
): Camera {
  const nextZoom = clampZoom(zoom);
  const width = Number.isFinite(view.width) && view.width > 0 ? view.width : 1;
  const height = Number.isFinite(view.height) && view.height > 0 ? view.height : 1;
  return clampCamera({
    zoom: nextZoom,
    x: worldX - width / (2 * nextZoom),
    y: worldY - height / (2 * nextZoom),
  });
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
  return clampCamera({
    zoom,
    x: bounds.x + bounds.width / 2 - worldW / 2,
    y: bounds.y + bounds.height / 2 - worldH / 2,
  });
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
