// Hit test — find the topmost node whose resolved box contains a point.
import type { Id } from "@layouthero/core";
import type { ResolvedNode } from "./layout";

export interface HitResult {
  nodeId: Id | null;
  box: { x: number; y: number; width: number; height: number } | null;
}

export function hitTest(nodes: Map<Id, ResolvedNode>, x: number, y: number): HitResult {
  // Back-to-front order: last drawn is topmost. Iterate in reverse to find topmost first.
  const sorted = [...nodes.values()].sort((a, b) => {
    const dy = a.box.y - b.box.y;
    if (dy !== 0) return dy;
    return a.box.x - b.box.x;
  });

  for (let i = sorted.length - 1; i >= 0; i--) {
    const node = sorted[i];
    const b = node.box;
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) {
      return { nodeId: node.id, box: b };
    }
  }

  return { nodeId: null, box: null };
}
