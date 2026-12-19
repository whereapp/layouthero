import { MAX_COORDINATE, type Document, type Layout, type Node, type Token } from "@layouthero/core";
import { MAX_RENDER_SURFACE } from "./surface.ts";
import type { Camera } from "./types.ts";

export type PixelPreviewScale = "off" | 1 | 2;

export const PIXEL_GRID_MIN_ZOOM = 4;
export const MAX_PIXEL_GRID_LINES_PER_AXIS = 400;

export interface PixelPreviewSceneKey {
  wire: string;
  pageId: string;
  pixelPreviewScale: PixelPreviewScale;
}

export interface PixelGridLine {
  axis: "x" | "y";
  worldPos: number;
  screenPos: number;
}

/**
 * Guard against displaying a stale raster buffer from a previous preview scale,
 * document revision, or page. Changing `pixelPreviewScale` invalidates any cached scene immediately.
 */
export function isPixelPreviewSceneValid(
  state: { wire: string; pageId: string; pixelPreviewScale: PixelPreviewScale } | null,
  expected: PixelPreviewSceneKey,
): boolean {
  if (!state) return false;
  return (
    state.wire === expected.wire &&
    state.pageId === expected.pageId &&
    state.pixelPreviewScale === expected.pixelPreviewScale
  );
}

export function targetRasterSize(
  renderSize: { width: number; height: number },
  scale: PixelPreviewScale,
): { ok: true; width: number; height: number; rasterScale: 1 | 2 } | { ok: false; error: string } {
  const factor: 1 | 2 = scale === 2 ? 2 : 1;
  const width = Math.max(1, Math.round(renderSize.width * factor));
  const height = Math.max(1, Math.round(renderSize.height * factor));
  if (width > MAX_RENDER_SURFACE || height > MAX_RENDER_SURFACE) {
    return {
      ok: false,
      error: `Podgląd pikselowy ${factor}× (${width}×${height}) przekracza limit powierzchni ${MAX_RENDER_SURFACE} px.`,
    };
  }
  return { ok: true, width, height, rasterScale: factor };
}

function scaleBound(value: number, factor: number): number {
  if (!Number.isFinite(value)) return value;
  const scaled = value * factor;
  return Math.min(MAX_COORDINATE, Math.max(-MAX_COORDINATE, scaled));
}

function scaleLayout(layout: Layout, factor: number): Layout {
  if (layout.kind === "none") return layout;
  const padding = {
    top: scaleBound(layout.padding.top, factor),
    right: scaleBound(layout.padding.right, factor),
    bottom: scaleBound(layout.padding.bottom, factor),
    left: scaleBound(layout.padding.left, factor),
  };
  if (layout.kind === "wrap") {
    return {
      ...layout,
      gap: scaleBound(layout.gap, factor),
      row_gap: scaleBound(layout.row_gap, factor),
      padding,
    };
  }
  if (layout.kind === "grid") {
    return {
      ...layout,
      gap: scaleBound(layout.gap, factor),
      row_gap: scaleBound(layout.row_gap, factor),
      padding,
    };
  }
  return {
    ...layout,
    gap: scaleBound(layout.gap, factor),
    padding,
  };
}

function scaleTypographyObject(
  value: Record<string, unknown>,
  factor: number,
): Record<string, unknown> {
  return {
    ...value,
    ...(typeof value.font_size === "number" ? { font_size: scaleBound(value.font_size, factor) } : {}),
    ...(typeof value.line_height === "number" ? { line_height: scaleBound(value.line_height, factor) } : {}),
    ...(typeof value.letter_spacing === "number"
      ? { letter_spacing: scaleBound(value.letter_spacing, factor) }
      : {}),
  };
}

function scaleTokenModeEntry(kind: Token["kind"]["kind"], entry: unknown, factor: number): unknown {
  if (entry === null || entry === undefined || typeof entry === "string") return entry;
  if ((kind === "spacing" || kind === "radius") && typeof entry === "number") {
    return scaleBound(entry, factor);
  }
  if (kind === "typography" && typeof entry === "object" && !Array.isArray(entry)) {
    const rec = entry as Record<string, unknown>;
    if ("alias" in rec) return entry;
    return scaleTypographyObject(rec, factor);
  }
  return entry;
}

function scaleToken(token: Token, factor: number): Token {
  if (token.kind.kind === "color") return token;
  let value: unknown = token.value;
  if ((token.kind.kind === "spacing" || token.kind.kind === "radius") && typeof token.value === "number") {
    value = scaleBound(token.value, factor);
  } else if (
    token.kind.kind === "typography" &&
    token.value !== null &&
    typeof token.value === "object" &&
    !Array.isArray(token.value)
  ) {
    value = scaleTypographyObject(token.value as Record<string, unknown>, factor);
  }
  const modes = token.modes
    ? {
        ...(token.modes.light !== undefined
          ? { light: scaleTokenModeEntry(token.kind.kind, token.modes.light, factor) }
          : {}),
        ...(token.modes.dark !== undefined
          ? { dark: scaleTokenModeEntry(token.kind.kind, token.modes.dark, factor) }
          : {}),
      }
    : undefined;
  return {
    ...token,
    value,
    ...(modes ? { modes } : {}),
  };
}

function scaleNode(node: Node, factor: number): Node {
  const overrides = { ...node.overrides };
  if (typeof overrides.radius === "number") {
    overrides.radius = scaleBound(overrides.radius, factor);
  }
  if (
    overrides.typography &&
    typeof overrides.typography === "object" &&
    !Array.isArray(overrides.typography)
  ) {
    overrides.typography = scaleTypographyObject(
      overrides.typography as Record<string, unknown>,
      factor,
    );
  }
  return {
    ...node,
    geometry: {
      ...node.geometry,
      x: scaleBound(node.geometry.x, factor),
      y: scaleBound(node.geometry.y, factor),
      width: scaleBound(node.geometry.width, factor),
      height: scaleBound(node.geometry.height, factor),
    },
    layout: scaleLayout(node.layout, factor),
    min: [scaleBound(node.min[0], factor), scaleBound(node.min[1], factor)],
    max: [scaleBound(node.max[0], factor), scaleBound(node.max[1], factor)],
    overrides,
    ...(node.text
      ? {
          text: {
            ...node.text,
            font_size: scaleBound(node.text.font_size, factor),
          },
        }
      : {}),
  };
}

/**
 * Create a non-canonical derived document scaled by `scale` for target export raster projection.
 */
export function buildPixelPreviewDocument(document: Document, scale: 1 | 2): Document {
  if (scale === 1) return document;
  return {
    ...document,
    tokens: document.tokens.map((token) => scaleToken(token, scale)),
    components: document.components.map((component) => ({
      ...component,
      nodes: component.nodes.map((node) => scaleNode(node, scale)),
    })),
    manifest: {
      ...document.manifest,
      pages: document.manifest.pages.map((page) => ({
        ...page,
        nodes: page.nodes.map((node) => scaleNode(node, scale)),
      })),
    },
  };
}

export function normalizeSceneBoxesFromRaster<
  T extends { x: number; y: number; width: number; height: number },
>(nodes: readonly T[], rasterScale: 1 | 2): T[] {
  if (rasterScale === 1) return [...nodes];
  return nodes.map((node) => ({
    ...node,
    x: node.x / rasterScale,
    y: node.y / rasterScale,
    width: node.width / rasterScale,
    height: node.height / rasterScale,
  }));
}

export function computePixelGridLines(input: {
  camera: Camera;
  viewSize: { width: number; height: number };
  scale: PixelPreviewScale;
  worldBounds?: { width: number; height: number } | null;
}): PixelGridLine[] {
  const { camera, viewSize, scale, worldBounds } = input;
  if (scale === "off" || !Number.isFinite(camera.zoom) || camera.zoom < PIXEL_GRID_MIN_ZOOM) {
    return [];
  }
  if (viewSize.width <= 0 || viewSize.height <= 0) return [];

  const stepWorld = 1 / scale;
  const viewMinX = camera.x;
  const viewMaxX = camera.x + viewSize.width / camera.zoom;
  const viewMinY = camera.y;
  const viewMaxY = camera.y + viewSize.height / camera.zoom;

  const minX = Math.max(worldBounds ? 0 : -Infinity, viewMinX);
  const maxX = Math.min(worldBounds ? worldBounds.width : Infinity, viewMaxX);
  const minY = Math.max(worldBounds ? 0 : -Infinity, viewMinY);
  const maxY = Math.min(worldBounds ? worldBounds.height : Infinity, viewMaxY);

  const lines: PixelGridLine[] = [];

  if (maxX > minX) {
    const startIdx = Math.ceil(minX / stepWorld);
    const endIdx = Math.floor(maxX / stepWorld);
    const count = endIdx - startIdx + 1;
    if (count > 0 && count <= MAX_PIXEL_GRID_LINES_PER_AXIS) {
      for (let i = startIdx; i <= endIdx; i += 1) {
        const worldPos = i * stepWorld;
        lines.push({
          axis: "x",
          worldPos,
          screenPos: (worldPos - camera.x) * camera.zoom,
        });
      }
    }
  }

  if (maxY > minY) {
    const startIdx = Math.ceil(minY / stepWorld);
    const endIdx = Math.floor(maxY / stepWorld);
    const count = endIdx - startIdx + 1;
    if (count > 0 && count <= MAX_PIXEL_GRID_LINES_PER_AXIS) {
      for (let i = startIdx; i <= endIdx; i += 1) {
        const worldPos = i * stepWorld;
        lines.push({
          axis: "y",
          worldPos,
          screenPos: (worldPos - camera.y) * camera.zoom,
        });
      }
    }
  }

  return lines;
}

export function extractRgbaSlice(
  rgba: Uint8Array,
  sceneWidth: number,
  rect: { x: number; y: number; width: number; height: number },
): Uint8Array {
  const out = new Uint8Array(rect.width * rect.height * 4);
  for (let row = 0; row < rect.height; row += 1) {
    const srcStart = ((rect.y + row) * sceneWidth + rect.x) * 4;
    const dstStart = row * rect.width * 4;
    out.set(rgba.subarray(srcStart, srcStart + rect.width * 4), dstStart);
  }
  return out;
}
