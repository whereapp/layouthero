/**
 * PF06 — incremental change upload.
 *
 * Instead of re-sending the full document every frame, compute a revision +
 * field-level diff between two canonical snapshots and send only the changed
 * node fields. Structural changes (node add/remove/reparent, child order, page
 * set, tokens, components) or any field outside the patchable subset force a
 * full synchronization. A missing or mismatched base revision also forces a
 * full sync (PF06 negative test), enforced by the Rust session.
 *
 * This module never mutates a document; it only observes successive snapshots
 * produced by the validated command/transaction API.
 */
import type { Document, Node } from "@layouthero/core";
import { toJson } from "@layouthero/core";
import type {
  NodeFieldChange,
  RendererFrameScene,
  RustRenderer,
} from "./session.ts";

/** Node fields the Rust patch path can apply in place. */
export const PATCHABLE_FIELDS = [
  "geometry",
  "paint",
  "visible",
  "locked",
  "name",
  "text",
  "size_mode",
  "min",
  "max",
  "layout",
] as const;

export type PatchableField = (typeof PATCHABLE_FIELDS)[number];

export interface DocumentDiff {
  baseRevision: number;
  revision: number;
  changes: NodeFieldChange[];
  /** True when a full snapshot is required instead of a field diff. */
  structural: boolean;
}

function fieldJson(node: Node, field: PatchableField): string {
  return JSON.stringify((node as unknown as Record<string, unknown>)[field] ?? null);
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Compute a field-level diff between two snapshots of the same document.
 * Returns `structural: true` when the change cannot be expressed as node field
 * patches (so the caller must send a full snapshot).
 */
export function diffDocuments(prev: Document, next: Document): DocumentDiff {
  const baseRevision = prev.manifest.revision;
  const revision = next.manifest.revision;
  const full: DocumentDiff = { baseRevision, revision, changes: [], structural: true };

  if (revision <= baseRevision) return full;
  if (prev.manifest.pages.length !== next.manifest.pages.length) return full;
  if (!sameJson(prev.tokens, next.tokens)) return full;
  if (!sameJson(prev.components, next.components)) return full;
  if (!sameJson(prev.manifest.artwork_theme, next.manifest.artwork_theme)) return full;

  const changes: NodeFieldChange[] = [];
  for (let p = 0; p < prev.manifest.pages.length; p += 1) {
    const prevPage = prev.manifest.pages[p]!;
    const nextPage = next.manifest.pages[p]!;
    if (prevPage.id.value !== nextPage.id.value) return full;
    if (!sameJson(prevPage.ordered_root_ids, nextPage.ordered_root_ids)) return full;
    if (prevPage.nodes.length !== nextPage.nodes.length) return full;

    const nextById = new Map(nextPage.nodes.map((n) => [n.id.value, n]));
    for (const prevNode of prevPage.nodes) {
      const nextNode = nextById.get(prevNode.id.value);
      if (!nextNode) return full;
      if (
        !sameJson(prevNode.parent_id, nextNode.parent_id) ||
        !sameJson(prevNode.children, nextNode.children) ||
        prevNode.kind !== nextNode.kind
      ) {
        return full;
      }
      const fields: Record<string, unknown> = {};
      let changed = false;
      for (const field of PATCHABLE_FIELDS) {
        if (fieldJson(prevNode, field) !== fieldJson(nextNode, field)) {
          fields[field] = (nextNode as unknown as Record<string, unknown>)[field];
          changed = true;
        }
      }
      // Any non-patchable field difference forces a full sync.
      if (
        !sameJson(prevNode.asset_ref, nextNode.asset_ref) ||
        !sameJson(prevNode.component_ref, nextNode.component_ref) ||
        !sameJson(prevNode.overrides, nextNode.overrides) ||
        !sameJson(prevNode.token_bindings, nextNode.token_bindings) ||
        !sameJson(prevNode.variant, nextNode.variant) ||
        !sameJson(prevNode.semantic_role, nextNode.semantic_role)
      ) {
        return full;
      }
      if (changed) {
        changes.push({ id: prevNode.id.value, fields });
      }
    }
  }
  return { baseRevision, revision, changes, structural: false };
}

export interface SyncResult {
  scene: RendererFrameScene;
  mode: "full" | "patch";
  bytesSent: number;
}

export interface RendererSyncOptions {
  profile?: "rectangles" | "shapes";
}

/**
 * Tracks the last synchronized snapshot and uploads either a full document or
 * a revision + field diff. Falls back to a full sync on structural change,
 * viewport/profile change, or a rejected patch (e.g. revision mismatch).
 */
export class RendererSync {
  private last: { document: Document; width: number; height: number; profile: string } | null =
    null;
  private readonly projectFrameWire: NonNullable<RustRenderer["projectFrameWire"]>;
  private readonly patchFrame: NonNullable<RustRenderer["patchFrame"]>;
  private readonly options?: RendererSyncOptions;

  constructor(renderer: RustRenderer, options?: RendererSyncOptions) {
    if (!renderer.projectFrameWire || !renderer.patchFrame) {
      throw new Error("RendererSync requires the interaction-path frame API (projectFrameWire/patchFrame)");
    }
    this.projectFrameWire = renderer.projectFrameWire;
    this.patchFrame = renderer.patchFrame;
    this.options = options;
  }

  private full(next: Document, width: number, height: number): SyncResult {
    const wire = toJson(next);
    const payload = JSON.stringify({
      document: JSON.parse(wire) as unknown,
      width,
      height,
      ...(this.options?.profile === "shapes" ? { profile: "shapes" } : {}),
    });
    const scene = this.projectFrameWire(wire, width, height, this.options);
    this.last = {
      document: next,
      width,
      height,
      profile: this.options?.profile ?? "rectangles",
    };
    return { scene, mode: "full", bytesSent: payload.length };
  }

  sync(next: Document, width: number, height: number): SyncResult {
    const profile = this.options?.profile ?? "rectangles";
    if (
      !this.last ||
      this.last.width !== width ||
      this.last.height !== height ||
      this.last.profile !== profile
    ) {
      return this.full(next, width, height);
    }
    const diff = diffDocuments(this.last.document, next);
    if (diff.structural || diff.changes.length === 0) {
      // No patchable change: still refresh revision via a full snapshot so the
      // session revision stays aligned with the document.
      return this.full(next, width, height);
    }
    const request = {
      baseRevision: diff.baseRevision,
      revision: diff.revision,
      width,
      height,
      ...(profile === "shapes" ? { profile: "shapes" as const } : {}),
      changes: diff.changes,
    };
    const bytesSent = JSON.stringify(request).length;
    try {
      const scene = this.patchFrame(request);
      this.last = { document: next, width, height, profile };
      return { scene, mode: "patch", bytesSent };
    } catch {
      return this.full(next, width, height);
    }
  }
}