import type { Page } from "@layouthero/core";
import { unionBounds } from "./camera.ts";
import type { Rect, SceneBox } from "./types.ts";

export type SelectBlockReason =
  | "hidden"
  | "locked"
  | "hidden-ancestor"
  | "locked-ancestor"
  | "missing";

export type SelectBlock =
  | { ok: true }
  | { ok: false; reason: SelectBlockReason };

export function selectionBlock(page: Page, nodeId: string): SelectBlock {
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const node = byId.get(nodeId);
  if (!node) return { ok: false, reason: "missing" };
  if (!node.visible) return { ok: false, reason: "hidden" };
  if (node.locked) return { ok: false, reason: "locked" };

  const seen = new Set<string>([nodeId]);
  let parent = node.parent_id;
  while (parent) {
    if (seen.has(parent.value)) break;
    seen.add(parent.value);
    const ancestor = byId.get(parent.value);
    if (!ancestor) return { ok: false, reason: "missing" };
    if (!ancestor.visible) return { ok: false, reason: "hidden-ancestor" };
    if (ancestor.locked) return { ok: false, reason: "locked-ancestor" };
    parent = ancestor.parent_id;
  }
  return { ok: true };
}

export function describeSelectionBlock(
  page: Page,
  nodeId: string,
  reason: SelectBlockReason,
): string {
  const name = page.nodes.find((node) => node.id.value === nodeId)?.name ?? nodeId;
  switch (reason) {
    case "hidden":
      return `${name} is hidden.`;
    case "locked":
      return `${name} is locked.`;
    case "hidden-ancestor":
      return `${name} is under a hidden ancestor.`;
    case "locked-ancestor":
      return `${name} is under a locked ancestor.`;
    case "missing":
      return `${name} is not in this page.`;
  }
}

/** Document paint order: parent, then children, following root order. */
export function paintOrder(page: Page): string[] {
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const order: string[] = [];
  const walk = (id: string) => {
    const node = byId.get(id);
    if (!node) return;
    order.push(id);
    for (const child of node.children) walk(child.value);
  };
  for (const root of page.ordered_root_ids) walk(root.value);
  return order;
}

export interface SelectHit {
  id: string | null;
  blockedId: string | null;
  reason: SelectBlockReason | null;
}

function ellipseContains(
  x: number,
  y: number,
  w: number,
  h: number,
  px: number,
  py: number,
): boolean {
  if (w <= 0 || h <= 0) return false;
  const rx = w * 0.5;
  const ry = h * 0.5;
  const nx = (px - (x + rx)) / rx;
  const ny = (py - (y + ry)) / ry;
  return nx * nx + ny * ny <= 1.0;
}

function containsPoint(box: Rect, x: number, y: number): boolean {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function intersectRects(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

/** Match renderer clipping while allowing locked hits to fall through. */
export function topmostSelectable(
  page: Page,
  sceneNodes: readonly SceneBox[],
  x: number,
  y: number,
): SelectHit {
  const byScene = new Map(sceneNodes.map((node) => [node.id, node]));
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const order = paintOrder(page);
  const clipped = new Set<string>();
  for (const id of order) {
    const parentId = byId.get(id)?.parent_id?.value;
    if (!parentId) continue;
    const parentBox = byScene.get(parentId);
    if (
      clipped.has(parentId) ||
      (byId.get(parentId)?.kind === "frame" && parentBox && !containsPoint(parentBox, x, y))
    ) {
      clipped.add(id);
    }
  }
  let blockedId: string | null = null;
  let reason: SelectBlockReason | null = null;
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const id = order[index]!;
    const box = byScene.get(id);
    if (!box?.painted || clipped.has(id)) continue;
    const kind = box.kind ?? byId.get(id)?.kind;
    const inside =
      kind === "ellipse"
        ? ellipseContains(box.x, box.y, box.width, box.height, x, y)
        : containsPoint(box, x, y);
    if (!inside) continue;
    const block = selectionBlock(page, id);
    if (block.ok) return { id, blockedId, reason };
    if (!blockedId) {
      blockedId = id;
      reason = block.reason;
    }
  }
  return { id: null, blockedId, reason };
}

export function marqueeSelectable(
  page: Page,
  sceneNodes: readonly SceneBox[],
  marquee: Rect,
): string[] {
  const byScene = new Map(sceneNodes.map((node) => [node.id, node]));
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const order = paintOrder(page);
  const clipByNode = new Map<string, Rect | null>();
  const hits: string[] = [];

  for (const id of order) {
    const node = byId.get(id);
    const parentId = node?.parent_id?.value;
    let activeClip: Rect | null = null;
    if (parentId) {
      const parentClip = clipByNode.get(parentId) ?? null;
      const parentNode = byId.get(parentId);
      const parentBox = byScene.get(parentId) ?? parentNode?.geometry ?? null;
      if (parentNode?.kind === "frame" && parentBox) {
        activeClip = parentClip ? intersectRects(parentClip, parentBox) : parentBox;
      } else {
        activeClip = parentClip;
      }
      if (parentNode?.kind === "frame" && !activeClip) {
        clipByNode.set(id, { x: 0, y: 0, width: 0, height: 0 });
        continue;
      }
    }
    clipByNode.set(id, activeClip);

    const box = byScene.get(id);
    if (!box?.painted) continue;
    if (!selectionBlock(page, id).ok) continue;
    const effective = activeClip ? intersectRects(box, activeClip) : box;
    if (!effective) continue;
    if (rectsIntersect(effective, marquee)) {
      hits.push(id);
    }
  }
  return hits;
}

export function boundsForPage(page: Page, sceneNodes: readonly SceneBox[] | null): Rect {
  const byNodeId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const visibleRoots = page.ordered_root_ids.filter((root) => byNodeId.get(root.value)?.visible !== false);
  const roots = visibleRoots.length > 0 ? visibleRoots : page.ordered_root_ids;
  const boxes: Rect[] = [];
  if (sceneNodes) {
    const byId = new Map(sceneNodes.map((node) => [node.id, node]));
    for (const root of roots) {
      const box = byId.get(root.value);
      if (box) boxes.push(box);
    }
  }
  if (boxes.length === 0) {
    for (const root of roots) {
      const node = byNodeId.get(root.value);
      if (node) boxes.push(node.geometry);
    }
  }
  return unionBounds(boxes) ?? { x: 0, y: 0, width: 320, height: 240 };
}

export function worldToLocalRect(
  page: Page,
  sceneNodes: readonly SceneBox[] | null,
  nodeId: string,
  worldRect: Rect,
): { rect: Rect; autoLayoutParent: string | null } {
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const node = byId.get(nodeId);
  if (!node || !node.parent_id) {
    return { rect: worldRect, autoLayoutParent: null };
  }
  const parent = byId.get(node.parent_id.value);
  if (!parent) {
    return { rect: worldRect, autoLayoutParent: null };
  }
  const autoLayoutParent =
    parent.layout.kind === "row" || parent.layout.kind === "column" ? parent.layout.kind : null;
  const parentScene = sceneNodes?.find((item) => item.id === parent.id.value);
  const parentOrigin = parentScene ?? parent.geometry;
  return {
    rect: {
      x: Math.round((worldRect.x - parentOrigin.x) * 1000) / 1000,
      y: Math.round((worldRect.y - parentOrigin.y) * 1000) / 1000,
      width: worldRect.width,
      height: worldRect.height,
    },
    autoLayoutParent,
  };
}

export function boundsForIds(
  page: Page,
  sceneNodes: readonly SceneBox[] | null,
  ids: readonly string[],
): Rect | null {
  const sceneById = new Map((sceneNodes ?? []).map((node) => [node.id, node]));
  const nodeById = new Map(page.nodes.map((node) => [node.id.value, node]));
  const boxes: Rect[] = [];
  for (const id of ids) {
    const sceneBox = sceneById.get(id);
    if (sceneBox) boxes.push(sceneBox);
    else {
      const node = nodeById.get(id);
      if (node) boxes.push(node.geometry);
    }
  }
  return unionBounds(boxes);
}

export function toggleSelection(selection: readonly string[], id: string): string[] {
  return selection.includes(id) ? selection.filter((item) => item !== id) : [...selection, id];
}

/** Selection ids with no selected ancestor. Deleting these covers the whole selection subtrees. */
export function topmostIds(page: Page, ids: readonly string[]): string[] {
  const selected = new Set(ids);
  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  return ids.filter((id) => {
    let parent = byId.get(id)?.parent_id ?? null;
    while (parent) {
      if (selected.has(parent.value)) return false;
      parent = byId.get(parent.value)?.parent_id ?? null;
    }
    return true;
  });
}
