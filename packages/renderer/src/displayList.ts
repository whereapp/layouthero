// Display list — serialized draw commands produced from resolved layout.
// Framework-independent: plain data, no DOM/canvas dependencies.
import type { Id, NodeKind, Paint } from "@layouthero/core";
import type { ResolvedNode } from "./layout";

export type DrawOp =
  | { kind: "rect"; nodeId: Id; nodeKind: NodeKind; x: number; y: number; width: number; height: number; paint: Paint }
  | { kind: "text"; nodeId: Id; x: number; y: number; text: string; paint: Paint };

export interface DisplayList {
  ops: DrawOp[];
  width: number;
  height: number;
}

export function buildDisplayList(nodes: Map<Id, ResolvedNode>, viewportWidth: number, viewportHeight: number): DisplayList {
  const ops: DrawOp[] = [];

  // Sort by y then x for stable, back-to-front draw order.
  const sorted = [...nodes.values()].sort((a, b) => {
    const dy = a.box.y - b.box.y;
    if (dy !== 0) return dy;
    return a.box.x - b.box.x;
  });

  for (const node of sorted) {
    ops.push({
      kind: "rect",
      nodeId: node.id,
      nodeKind: "rect",
      x: node.box.x,
      y: node.box.y,
      width: node.box.width,
      height: node.box.height,
      paint: { kind: "solid", r: 0.2, g: 0.4, b: 0.8, a: 1 },
    });
  }

  return { ops, width: viewportWidth, height: viewportHeight };
}
