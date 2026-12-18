import type { Page } from "@layouthero/core";

export const MAX_RENDER_SURFACE = 4096;

export type SurfaceSize =
  | { ok: true; width: number; height: number; warnings: string[] }
  | { ok: false; error: string };

/**
 * Integer CSS-px surface for `project(document, width, height)`.
 * This is the layout viewport, not the camera. Pan and zoom stay in the view transform.
 */
export function surfaceForPage(page: Page): SurfaceSize {
  let width = 1;
  let height = 1;
  const warnings: string[] = [];
  for (const node of page.nodes) {
    const right = node.geometry.x + node.geometry.width;
    const bottom = node.geometry.y + node.geometry.height;
    if (!Number.isFinite(right) || !Number.isFinite(bottom)) {
      return { ok: false, error: "Non-finite geometry cannot size the renderer surface." };
    }
    if (node.geometry.x < 0 || node.geometry.y < 0) {
      warnings.push(
        `${node.name} has a negative origin. The renderer surface starts at 0,0 and clips that area.`,
      );
    }
    width = Math.max(width, Math.ceil(right));
    height = Math.max(height, Math.ceil(bottom));
  }
  if (width > MAX_RENDER_SURFACE || height > MAX_RENDER_SURFACE) {
    return {
      ok: false,
      error: `Page extent ${width}×${height} exceeds the ${MAX_RENDER_SURFACE} CSS px renderer surface.`,
    };
  }
  return { ok: true, width, height, warnings };
}
