import { createId, MAX_COORDINATE, type Document, type Node, type Page } from "@layouthero/core";
import { selectionBlock } from "./selection.ts";
import type { CanvasBatch } from "./types.ts";

export interface DuplicateOffset {
  x: number;
  y: number;
}

/** Offset used when there is no remembered vector or the remembered one is stale. */
export const DEFAULT_DUPLICATE_OFFSET: DuplicateOffset = { x: 24, y: 0 };

export interface DuplicateMemory {
  /** Revision produced by the last duplicate command. */
  revision: number;
  /** IDs of the top-level copies created by the last duplicate command. */
  selectionIds: string[];
  offset: DuplicateOffset;
}

export type DuplicateCommandResult =
  | {
      ok: true;
      batch: CanvasBatch;
      newIds: string[];
      offset: DuplicateOffset;
      memory: DuplicateMemory;
    }
  | { ok: false; message: string };

function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Reuse the last duplicate vector only while the selection still points at the
 * copies and no document mutation happened since. Any revision change or
 * selection change resets to the default offset.
 */
export function inferDuplicateOffset(input: {
  memory: DuplicateMemory | null;
  selection: readonly string[];
  revision: number;
}): DuplicateOffset {
  const memory = input.memory;
  if (!memory) return { ...DEFAULT_DUPLICATE_OFFSET };
  if (memory.revision !== input.revision) return { ...DEFAULT_DUPLICATE_OFFSET };
  if (!sameSelection(memory.selectionIds, input.selection)) return { ...DEFAULT_DUPLICATE_OFFSET };
  const { x, y } = memory.offset;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ...DEFAULT_DUPLICATE_OFFSET };
  if (x === 0 && y === 0) return { ...DEFAULT_DUPLICATE_OFFSET };
  return { x, y };
}

export function rememberDuplicate(
  selectionIds: readonly string[],
  revision: number,
  offset: DuplicateOffset,
): DuplicateMemory {
  return { revision, selectionIds: [...selectionIds], offset: { ...offset } };
}

function findPage(document: Document, pageId: string): Page | undefined {
  return document.manifest.pages.find((page) => page.id.value === pageId);
}

/**
 * Build one CreateNode batch that duplicates the selected subtrees.
 * Copies receive fresh stable IDs, keep all non-ID fields and move by `offset`.
 */
export function duplicateSelectionCommand(input: {
  document: Document;
  pageId: string;
  selection: readonly string[];
  memory: DuplicateMemory | null;
  makeId?: () => string;
}): DuplicateCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  if (input.selection.length === 0) return { ok: false, message: "No layers selected." };

  const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
  const sources = input.selection
    .map((id) => ({ id, node: byId.get(id) }))
    .filter((entry): entry is { id: string; node: Node } => entry.node !== undefined);
  if (sources.length === 0) return { ok: false, message: "Selected layers are not on this page." };
  for (const entry of sources) {
    const block = selectionBlock(page, entry.id);
    if (!block.ok) return { ok: false, message: `${entry.node.name} cannot be duplicated (${block.reason}).` };
  }

  const offset = inferDuplicateOffset({
    memory: input.memory,
    selection: input.selection,
    revision: input.document.manifest.revision,
  });
  const makeId = input.makeId ?? (() => createId().value);
  const newIdsBySource = new Map<string, string>();
  const order: string[] = [];
  const visited = new Set<string>();

  // Resolve every new ID first so child lists and parent links can reference copies.
  const assignIds = (sourceId: string): string | null => {
    if (visited.has(sourceId)) return null;
    const node = byId.get(sourceId);
    if (!node) return null;
    visited.add(sourceId);
    const newId = makeId();
    newIdsBySource.set(sourceId, newId);
    order.push(sourceId);
    for (const child of node.children) assignIds(child.value);
    return newId;
  };

  const topSources: Array<{ id: string; node: Node; newId: string }> = [];
  for (const entry of sources) {
    const newId = assignIds(entry.id);
    if (newId === null) continue;
    topSources.push({ ...entry, newId });
  }
  if (topSources.length === 0) return { ok: false, message: "Nothing to duplicate." };

  const firstPageId = input.document.manifest.pages[0]?.id.value;
  for (const entry of topSources) {
    if (entry.node.parent_id === null && input.pageId !== firstPageId) {
      return {
        ok: false,
        message:
          "A root copy can only be created on the first page. The command service places parentless nodes on pages[0].",
      };
    }
  }

  const operations: Array<{ kind: "CreateNode"; node: Node }> = [];
  for (const sourceId of order) {
    const source = byId.get(sourceId);
    const newId = newIdsBySource.get(sourceId);
    if (!source || !newId) continue;
    const x = source.geometry.x + offset.x;
    const y = source.geometry.y + offset.y;
    if (Math.abs(x) > MAX_COORDINATE || Math.abs(y) > MAX_COORDINATE) {
      return { ok: false, message: "Copy position exceeds the coordinate limit." };
    }
    const copy = structuredClone(source);
    copy.id = { value: newId };
    copy.parent_id = source.parent_id ? { value: newIdsBySource.get(source.parent_id.value) ?? source.parent_id.value } : null;
    copy.children = source.children
      .map((child) => newIdsBySource.get(child.value))
      .filter((value): value is string => value !== undefined)
      .map((value) => ({ value }));
    copy.geometry = { ...source.geometry, x, y };
    operations.push({ kind: "CreateNode", node: copy });
  }

  const topIds = topSources.map((entry) => entry.newId);
  const memory = rememberDuplicate(topIds, input.document.manifest.revision + 1, offset);
  return {
    ok: true,
    batch: { expected_revision: input.document.manifest.revision, operations },
    newIds: topIds,
    offset,
    memory,
  };
}
