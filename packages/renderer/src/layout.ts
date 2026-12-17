// Layout engine — deterministic semantic layout, ported from Rust lh-layout (N0-05).
// Computes resolved geometry (Box2d) per node from semantic Layout intent + viewport.
// No DOM, no framework imports. Pure TypeScript.
import type { Document, Node, Geometry, Id, Layout, SizeMode } from "@layouthero/core";

export interface Box2d {
  x: number;
  y: number;
  width: number;
  height: number;
}

export enum Overflow {
  None,
  Horizontal,
  Vertical,
  Both,
}

export interface ResolvedNode {
  id: Id;
  box: Box2d;
  overflow: Overflow;
}

export interface LayoutResult {
  nodes: Map<Id, ResolvedNode>;
  contentHash: string;
  affectedCount: number;
}

type AxisConstraint = { kind: "exact"; value: number } | { kind: "atMost"; value: number } | { kind: "hug" };

interface Constraint {
  width: AxisConstraint;
  height: AxisConstraint;
}

interface Measure {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
}

interface LayoutNode {
  id: Id;
  geometry: Geometry;
  layout: Layout;
  sizeMode: [SizeMode, SizeMode];
  min: [number, number];
  max: [number, number];
  children: Id[];
  resolved: Box2d | null;
  measure: Measure | null;
}

export class LayoutEngine {
  private nodes: Map<Id, LayoutNode>;
  private parentOf: Map<Id, Id>;
  private width: number;
  private height: number;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.nodes = new Map();
    this.parentOf = new Map();
    this.width = viewportWidth;
    this.height = viewportHeight;
  }

  addNode(node: Node, parentId: Id | null): void {
    this.nodes.set(node.id, {
      id: node.id,
      geometry: node.geometry,
      layout: node.layout,
      sizeMode: node.size_mode,
      min: node.min,
      max: node.max,
      children: [...node.children],
      resolved: null,
      measure: null,
    });
    if (parentId) {
      this.parentOf.set(node.id, parentId);
    }
  }

  private measureNode(id: Id): Measure {
    const cached = this.nodes.get(id)?.measure;
    if (cached) return cached;

    const node = this.nodes.get(id);
    if (!node) throw new Error(`Node ${id.value} not found in layout engine`);

    let childWidth = 0;
    let childHeight = 0;
    let maxChildW = 0;
    let maxChildH = 0;

    if (node.layout.kind === "row") {
      const { gap } = node.layout;
      for (let i = 0; i < node.children.length; i++) {
        if (i > 0) childWidth += gap;
        const m = this.measureNode(node.children[i]);
        childWidth += m.width;
        maxChildW = Math.max(maxChildW, m.width);
        maxChildH = Math.max(maxChildH, m.height);
      }
    } else if (node.layout.kind === "column") {
      const { gap } = node.layout;
      for (let i = 0; i < node.children.length; i++) {
        if (i > 0) childHeight += gap;
        const m = this.measureNode(node.children[i]);
        childHeight += m.height;
        maxChildW = Math.max(maxChildW, m.width);
        maxChildH = Math.max(maxChildH, m.height);
      }
    }

    const [pt, pr, pb, pl] = paddingOf(node.layout);

    const w = (() => {
      switch (node.sizeMode[0]) {
        case "fixed":
          return clamp(node.geometry.width, node.min[0], node.max[0]);
        case "hug":
          return clamp(childWidth + pl + pr, node.min[0], node.max[0]);
        case "fill":
          return Infinity;
      }
    })();

    const h = (() => {
      switch (node.sizeMode[1]) {
        case "fixed":
          return clamp(node.geometry.height, node.min[1], node.max[1]);
        case "hug":
          return clamp(childHeight + pt + pb, node.min[1], node.max[1]);
        case "fill":
          return Infinity;
      }
    })();

    const m: Measure = { width: w, height: h, minWidth: node.min[0], minHeight: node.min[1] };
    this.nodes.get(id)!.measure = m;
    return m;
  }

  private resolve(
    id: Id,
    constraint: Constraint,
    dirty: Set<Id>
  ): Box2d {
    dirty.add(id);
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Node ${id.value} not found`);

    const minW = node.min[0];
    const minH = node.min[1];
    const maxW = node.max[0];
    const maxH = node.max[1];

    const [pt, pr, pb, pl] = paddingOf(node.layout);
    const innerW = constraintValue(constraint.width) - pl - pr;
    const innerH = constraintValue(constraint.height) - pt - pb;

    const resolvedW = (() => {
      switch (node.sizeMode[0]) {
        case "fixed":
          return clamp(node.geometry.width, minW, Math.max(maxW, minW));
        case "hug": {
          const m = this.measureNode(id);
          return clamp(m.width, minW, Math.max(maxW, minW));
        }
        case "fill":
          return clamp(Math.max(innerW, 0), minW, Math.max(maxW, minW));
      }
    })();

    const resolvedH = (() => {
      switch (node.sizeMode[1]) {
        case "fixed":
          return clamp(node.geometry.height, minH, Math.max(maxH, minH));
        case "hug": {
          const m = this.measureNode(id);
          return clamp(m.height, minH, Math.max(maxH, minH));
        }
        case "fill":
          return clamp(Math.max(innerH, 0), minH, Math.max(maxH, minH));
      }
    })();

    const box: Box2d = {
      x: node.geometry.x,
      y: node.geometry.y,
      width: resolvedW,
      height: resolvedH,
    };

    let cursorX = pl;
    let cursorY = pt;

    if (node.layout.kind === "row") {
      const { gap } = node.layout;
      for (const childId of node.children) {
        const child = this.nodes.get(childId);
        if (!child) continue;
        const cw = (() => {
          switch (child.sizeMode[0]) {
            case "fixed":
              return child.geometry.width;
            case "hug":
              return this.measureNode(childId).width;
            case "fill":
              return resolvedW - pl - pr - cursorX;
          }
        })();
        const ch = (() => {
          switch (child.sizeMode[1]) {
            case "fixed":
              return child.geometry.height;
            case "hug":
              return this.measureNode(childId).height;
            case "fill":
              return resolvedH - pt - pb;
          }
        })();
        const childBox: Box2d = {
          x: box.x + cursorX,
          y: box.y + pt,
          width: clamp(cw, child.min[0], Math.max(child.max[0], child.min[0])),
          height: clamp(ch, child.min[1], Math.max(child.max[1], child.min[1])),
        };
        cursorX += childBox.width + gap;
        this.resolve(childId, { width: { kind: "exact", value: childBox.width }, height: { kind: "exact", value: childBox.height } }, dirty);
        this.nodes.get(childId)!.resolved = childBox;
      }
    } else if (node.layout.kind === "column") {
      const { gap } = node.layout;
      for (const childId of node.children) {
        const child = this.nodes.get(childId);
        if (!child) continue;
        const cw = (() => {
          switch (child.sizeMode[0]) {
            case "fixed":
              return child.geometry.width;
            case "hug":
              return this.measureNode(childId).width;
            case "fill":
              return resolvedW - pl - pr;
          }
        })();
        const ch = (() => {
          switch (child.sizeMode[1]) {
            case "fixed":
              return child.geometry.height;
            case "hug":
              return this.measureNode(childId).height;
            case "fill":
              return resolvedH - pt - pb - cursorY;
          }
        })();
        const childBox: Box2d = {
          x: box.x + pl,
          y: box.y + cursorY,
          width: clamp(cw, child.min[0], Math.max(child.max[0], child.min[0])),
          height: clamp(ch, child.min[1], Math.max(child.max[1], child.min[1])),
        };
        cursorY += childBox.height + gap;
        this.resolve(childId, { width: { kind: "exact", value: childBox.width }, height: { kind: "exact", value: childBox.height } }, dirty);
        this.nodes.get(childId)!.resolved = childBox;
      }
    } else {
      // LayoutNone: geometry passthrough
      for (const childId of node.children) {
        const child = this.nodes.get(childId);
        if (!child) continue;
        const childBox: Box2d = {
          x: box.x + child.geometry.x,
          y: box.y + child.geometry.y,
          width: child.geometry.width,
          height: child.geometry.height,
        };
        this.resolve(childId, { width: { kind: "exact", value: childBox.width }, height: { kind: "exact", value: childBox.height } }, dirty);
        this.nodes.get(childId)!.resolved = childBox;
      }
    }

    return box;
  }

  private setResolved(id: Id, box: Box2d): void {
    const node = this.nodes.get(id);
    if (node) node.resolved = box;
  }

  roots(): Id[] {
    const isChild = new Set<Id>();
    for (const [childId,] of this.parentOf) {
      isChild.add(childId);
    }
    return [...this.nodes.keys()].filter((id) => !isChild.has(id));
  }

  runLayout(roots: Id[]): LayoutResult {
    const affected = new Set<Id>();

    // Measure all roots bottom-up.
    for (const id of roots) {
      this.measureNode(id);
    }

    // Resolve top-down with viewport constraint.
    const rootConstraint: Constraint = {
      width: { kind: "exact", value: this.width },
      height: { kind: "exact", value: this.height },
    };
    for (const id of roots) {
      const b = this.resolve(id, rootConstraint, affected);
      this.setResolved(id, b);
      affected.add(id);
      this.markDescendants(id, affected);
    }

    const nodes = new Map<Id, ResolvedNode>();
    for (const [id, n] of this.nodes) {
      if (n.resolved) {
        nodes.set(id, {
          id,
          box: n.resolved,
          overflow: Overflow.None,
        });
      }
    }

    const contentHash = hashNodes(nodes);
    return { nodes, contentHash, affectedCount: affected.size };
  }

  private markDescendants(id: Id, affected: Set<Id>): void {
    const node = this.nodes.get(id);
    if (!node) return;
    for (const child of node.children) {
      affected.add(child);
      this.markDescendants(child, affected);
    }
  }
}

function paddingOf(layout: Layout): [number, number, number, number] {
  if (layout.kind === "row" || layout.kind === "column") {
    return [layout.padding.top, layout.padding.right, layout.padding.bottom, layout.padding.left];
  }
  return [0, 0, 0, 0];
}

function constraintValue(c: AxisConstraint): number {
  if (c.kind === "hug") return 0;
  return c.value;
}

function clamp(v: number, lo: number, hi: number): number {
  if (Number.isNaN(v)) return lo;
  return Math.min(Math.max(v, lo), hi);
}

function hashNodes(nodes: Map<Id, ResolvedNode>): string {
  let h = 2166136261;
  const entries = [...nodes.entries()].sort((a, b) => a[0].value.localeCompare(b[0].value));
  for (const [id, r] of entries) {
    h ^= hashString(id.value);
    h = (h * 16777619) >>> 0;
    h ^= hashFloat(r.box.x);
    h = (h * 16777619) >>> 0;
    h ^= hashFloat(r.box.y);
    h = (h * 16777619) >>> 0;
    h ^= hashFloat(r.box.width);
    h = (h * 16777619) >>> 0;
    h ^= hashFloat(r.box.height);
    h = (h * 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return h;
}

function hashFloat(v: number): number {
  const b = new DataView(new ArrayBuffer(4));
  b.setFloat32(0, v, false);
  return b.getInt32(0, false);
}

export function runLayoutOnDocument(doc: Document, viewportWidth: number, viewportHeight: number): LayoutResult {
  const engine = new LayoutEngine(viewportWidth, viewportHeight);
  for (const page of doc.manifest.pages) {
    for (const node of page.nodes) {
      engine.addNode(node, node.parent_id);
    }
  }
  const roots = engine.roots();
  return engine.runLayout(roots);
}
