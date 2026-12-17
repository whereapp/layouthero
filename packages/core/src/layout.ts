import {
  MAX_COORDINATE,
  type Alignment,
  type Document,
  type Layout,
  type Node,
  type Padding,
  type SizeMode,
} from "./index";
import { effectiveArtworkTheme, resolveNodeLayout } from "./tokens";

export type LayoutConstraintDiagnosticCode =
  | "INVALID_CONSTRAINT"
  | "PADDING_EXCEEDS_SIZE"
  | "CHILD_MIN_EXCEEDS_CONTAINER"
  | "FILL_IN_HUG_PARENT"
  | "OVERFLOW_HORIZONTAL"
  | "OVERFLOW_VERTICAL"
  | "OVERFLOW_BOTH";

export interface LayoutConstraintDiagnostic {
  code: LayoutConstraintDiagnosticCode;
  nodeId: string;
  message: string;
}

export interface ProjectedLayoutBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const VALID_SIZE_MODES = new Set<SizeMode>(["fixed", "fill", "hug"]);
const VALID_ALIGNMENTS = new Set<Alignment>(["start", "center", "end", "justify"]);

function checkNonNegativeScalar(label: string, value: number): string | null {
  if (!Number.isFinite(value)) {
    return `${label} must be a finite number.`;
  }
  if (value < 0) {
    return `${label} cannot be negative.`;
  }
  if (value > MAX_COORDINATE) {
    return `${label} exceeds the coordinate limit (${MAX_COORDINATE}).`;
  }
  return null;
}

/** Validate a Layout value before constructing a SetLayout or UpdateNode command. */
export function validateLayoutInput(layout: Layout): string | null {
  if (layout.kind === "none") return null;
  if (layout.kind !== "row" && layout.kind !== "column") {
    return `Unsupported layout kind "${String((layout as { kind?: unknown }).kind)}".`;
  }
  const gapErr = checkNonNegativeScalar("layout.gap", layout.gap);
  if (gapErr) return gapErr;
  if (!VALID_ALIGNMENTS.has(layout.align)) {
    return `Invalid layout alignment "${String(layout.align)}".`;
  }
  const padding: Padding = layout.padding;
  for (const side of ["top", "right", "bottom", "left"] as const) {
    const padErr = checkNonNegativeScalar(`layout.padding.${side}`, padding[side]);
    if (padErr) return padErr;
  }
  return null;
}

/** Validate size_mode, min, and max bounds (checking min <= max against current node state). */
export function validateSizingInput(
  input: {
    size_mode?: [SizeMode, SizeMode];
    min?: [number, number];
    max?: [number, number];
  },
  current?: Pick<Node, "min" | "max">,
): string | null {
  if (input.size_mode !== undefined) {
    if (
      !Array.isArray(input.size_mode) ||
      input.size_mode.length !== 2 ||
      !VALID_SIZE_MODES.has(input.size_mode[0]) ||
      !VALID_SIZE_MODES.has(input.size_mode[1])
    ) {
      return "size_mode must be a [fixed|fill|hug, fixed|fill|hug] tuple.";
    }
  }
  if (input.min !== undefined) {
    if (!Array.isArray(input.min) || input.min.length !== 2) {
      return "min must be a [width, height] tuple.";
    }
    const errW = checkNonNegativeScalar("min[0]", input.min[0]);
    if (errW) return errW;
    const errH = checkNonNegativeScalar("min[1]", input.min[1]);
    if (errH) return errH;
  }
  if (input.max !== undefined) {
    if (!Array.isArray(input.max) || input.max.length !== 2) {
      return "max must be a [width, height] tuple.";
    }
    const errW = checkNonNegativeScalar("max[0]", input.max[0]);
    if (errW) return errW;
    const errH = checkNonNegativeScalar("max[1]", input.max[1]);
    if (errH) return errH;
  }

  const effectiveMin: [number, number] = input.min ?? current?.min ?? [0, 0];
  const effectiveMax: [number, number] = input.max ?? current?.max ?? [MAX_COORDINATE, MAX_COORDINATE];
  if (effectiveMin[0] > effectiveMax[0]) {
    return `Impossible width constraint: min (${effectiveMin[0]}) exceeds max (${effectiveMax[0]}).`;
  }
  if (effectiveMin[1] > effectiveMax[1]) {
    return `Impossible height constraint: min (${effectiveMin[1]}) exceeds max (${effectiveMax[1]}).`;
  }
  return null;
}

/**
 * Analyze a node for impossible auto-layout constraints and overflow diagnostics.
 * Uses projected scene boxes when available, falling back to authored geometry.
 */
export function analyzeNodeLayoutDiagnostics(
  document: Document,
  pageId: string,
  nodeId: string,
  projectedBoxes?: readonly ProjectedLayoutBox[] | null,
): LayoutConstraintDiagnostic[] {
  const page = document.manifest.pages.find((p) => p.id.value === pageId);
  if (!page) return [];
  const byId = new Map(page.nodes.map((n) => [n.id.value, n]));
  const node = byId.get(nodeId);
  if (!node) return [];

  const boxMap = new Map<string, ProjectedLayoutBox>();
  if (projectedBoxes) {
    for (const box of projectedBoxes) {
      boxMap.set(box.id, box);
    }
  }

  const boxOf = (target: Node): ProjectedLayoutBox => {
    const projected = boxMap.get(target.id.value);
    if (projected) return projected;
    return {
      id: target.id.value,
      x: target.geometry.x,
      y: target.geometry.y,
      width: target.geometry.width,
      height: target.geometry.height,
    };
  };

  const diagnostics: LayoutConstraintDiagnostic[] = [];
  if (node.min[0] > node.max[0] || node.min[1] > node.max[1]) {
    diagnostics.push({
      code: "INVALID_CONSTRAINT",
      nodeId,
      message: `min (${node.min[0]}×${node.min[1]}) przekracza max (${node.max[0]}×${node.max[1]}).`,
    });
  }

  if (node.parent_id) {
    const parent = byId.get(node.parent_id.value);
    if (parent && parent.layout.kind !== "none") {
      if (node.size_mode[0] === "fill" && parent.size_mode[0] === "hug" && node.min[0] === 0) {
        diagnostics.push({
          code: "FILL_IN_HUG_PARENT",
          nodeId,
          message: "Tryb Fill (szerokość) wewnątrz rodzica Hug może skurczyć warstwę do 0 px bez Min W.",
        });
      }
      if (node.size_mode[1] === "fill" && parent.size_mode[1] === "hug" && node.min[1] === 0) {
        diagnostics.push({
          code: "FILL_IN_HUG_PARENT",
          nodeId,
          message: "Tryb Fill (wysokość) wewnątrz rodzica Hug może skurczyć warstwę do 0 px bez Min H.",
        });
      }
    }
  }

  const theme = effectiveArtworkTheme(document);
  const layout = resolveNodeLayout(document, node, theme);
  const nodeBox = boxOf(node);

  if (layout.kind === "none") {
    let overflowX = false;
    let overflowY = false;
    for (const childId of node.children) {
      const child = byId.get(childId.value);
      if (!child) continue;
      const cBox = boxOf(child);
      const relX = boxMap.has(child.id.value) && boxMap.has(node.id.value) ? cBox.x - nodeBox.x : child.geometry.x;
      const relY = boxMap.has(child.id.value) && boxMap.has(node.id.value) ? cBox.y - nodeBox.y : child.geometry.y;
      if (relX < -0.01 || relX + cBox.width > nodeBox.width + 0.01) {
        overflowX = true;
      }
      if (relY < -0.01 || relY + cBox.height > nodeBox.height + 0.01) {
        overflowY = true;
      }
    }
    pushOverflowDiagnostic(diagnostics, nodeId, overflowX, overflowY);
    return diagnostics;
  }

  const padH = layout.padding.left + layout.padding.right;
  const padV = layout.padding.top + layout.padding.bottom;
  if (padH > nodeBox.width + 0.01 || padV > nodeBox.height + 0.01) {
    diagnostics.push({
      code: "PADDING_EXCEEDS_SIZE",
      nodeId,
      message: `Padding (${padH}×${padV} px) przekracza rozmiar kontenera (${Math.round(nodeBox.width)}×${Math.round(nodeBox.height)} px).`,
    });
  }

  const children = node.children
    .map((cid) => byId.get(cid.value))
    .filter((child): child is Node => child !== undefined);
  const gapTotal = layout.gap * Math.max(0, children.length - 1);

  if (layout.kind === "row") {
    const minMain = children.reduce((acc, c) => acc + (c.size_mode[0] === "fixed" ? c.geometry.width : c.min[0]), 0) + gapTotal;
    if (minMain + padH > node.max[0] + 0.01) {
      diagnostics.push({
        code: "CHILD_MIN_EXCEEDS_CONTAINER",
        nodeId,
        message: `Suma minimalnych szerokości dzieci i odstępów (${Math.round(minMain + padH)} px) przekracza Max W (${node.max[0]} px).`,
      });
    }
    const contentW = children.reduce((acc, c) => acc + boxOf(c).width, 0) + gapTotal;
    const maxChildH = children.reduce((acc, c) => Math.max(acc, boxOf(c).height), 0);
    const innerW = nodeBox.width - padH;
    const innerH = nodeBox.height - padV;
    pushOverflowDiagnostic(diagnostics, nodeId, contentW > innerW + 0.01, maxChildH > innerH + 0.01);
  } else {
    const minMain = children.reduce((acc, c) => acc + (c.size_mode[1] === "fixed" ? c.geometry.height : c.min[1]), 0) + gapTotal;
    if (minMain + padV > node.max[1] + 0.01) {
      diagnostics.push({
        code: "CHILD_MIN_EXCEEDS_CONTAINER",
        nodeId,
        message: `Suma minimalnych wysokości dzieci i odstępów (${Math.round(minMain + padV)} px) przekracza Max H (${node.max[1]} px).`,
      });
    }
    const maxChildW = children.reduce((acc, c) => Math.max(acc, boxOf(c).width), 0);
    const contentH = children.reduce((acc, c) => acc + boxOf(c).height, 0) + gapTotal;
    const innerW = nodeBox.width - padH;
    const innerH = nodeBox.height - padV;
    pushOverflowDiagnostic(diagnostics, nodeId, maxChildW > innerW + 0.01, contentH > innerH + 0.01);
  }

  return diagnostics;
}

function pushOverflowDiagnostic(
  diagnostics: LayoutConstraintDiagnostic[],
  nodeId: string,
  horizontal: boolean,
  vertical: boolean,
): void {
  if (horizontal && vertical) {
    diagnostics.push({
      code: "OVERFLOW_BOTH",
      nodeId,
      message: "Przepełnienie (overflow) poziome i pionowe: zawartość przekracza granice kontenera.",
    });
  } else if (horizontal) {
    diagnostics.push({
      code: "OVERFLOW_HORIZONTAL",
      nodeId,
      message: "Przepełnienie (overflow) poziome: zawartość przekracza dostępną szerokość.",
    });
  } else if (vertical) {
    diagnostics.push({
      code: "OVERFLOW_VERTICAL",
      nodeId,
      message: "Przepełnienie (overflow) pionowe: zawartość przekracza dostępną wysokość.",
    });
  }
}
