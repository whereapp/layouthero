import {
  MAX_COORDINATE,
  setLayoutBatch,
  validateLayoutInput,
  validateSizingInput,
  validateTextBody,
  type Document,
  type Geometry,
  type Layout,
  type Node,
  type NodePatch,
  type Operation,
  type Page,
  type Paint,
  type TextBody,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";
import { validateGeometry } from "./frameCommand.ts";
import { validateLayoutGridForFrame } from "./layoutGrid.ts";
import { validateBaselineGridForFrame } from "./baselineGrid.ts";
import { describeSelectionBlock, selectionBlock } from "./selection.ts";

export type NodeCommandResult =
  | { ok: true; batch: CanvasBatch }
  | { ok: false; message: string };

export const MULTI_GEOMETRY_FIELDS = ["x", "y", "width", "height"] as const;
export type MultiGeometryField = (typeof MULTI_GEOMETRY_FIELDS)[number];

/** Node kinds whose geometry the inspector exposes for single and common multi-selection edits. */
export function supportsInspectorGeometry(kind: Node["kind"]): boolean {
  return kind === "frame" || kind === "rect" || kind === "ellipse" || kind === "text";
}

/** Report a field-level layout constraint that makes an authored geometry edit ineffective. */
export function geometryFieldBlockReason(
  page: Page,
  node: Node,
  field: MultiGeometryField,
): string | null {
  if (!supportsInspectorGeometry(node.kind)) {
    return `${node.name} (${node.kind}) does not support geometry editing.`;
  }
  const parent = node.parent_id
    ? page.nodes.find((candidate) => candidate.id.value === node.parent_id?.value)
    : undefined;
  if (!parent || parent.layout.kind === "none") return null;
  if (field === "x" || field === "y") {
    return `${node.name} is positioned by its parent ${parent.layout.kind} layout.`;
  }
  const axis = field === "width" ? 0 : 1;
  if (node.size_mode[axis] !== "fixed") {
    return `${node.name} ${field} is controlled by its parent ${parent.layout.kind} layout.`;
  }
  return null;
}

function findNodeOnPage(page: Page, id: string): Node | undefined {
  return page.nodes.find((node) => node.id.value === id);
}

function findPage(document: Document, pageId: string): Page | undefined {
  return document.manifest.pages.find((item) => item.id.value === pageId);
}

function batch(document: Document, operations: Operation[]): CanvasBatch {
  return { expected_revision: document.manifest.revision, operations };
}

function validatePaint(paint: Paint): string | null {
  if (paint.kind !== "solid") return null;
  for (const channel of ["r", "g", "b", "a"] as const) {
    const value = paint[channel];
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      return `Invalid paint channel ${channel}.`;
    }
  }
  return null;
}

function validateGeometryPatch(patch: Geometry): string | null {
  const geometryError = validateGeometry(patch);
  if (geometryError) return geometryError;
  if (!Number.isFinite(patch.rotation) || Math.abs(patch.rotation) > MAX_COORDINATE) {
    return "Node rotation is not finite or exceeds the coordinate limit.";
  }
  return null;
}

function validateTextPatch(text: TextBody | null): string | null {
  if (text === null) return null;
  const err = validateTextBody(text, "patch");
  if (err) return err.message;
  if (text.font_size > MAX_COORDINATE) {
    return "Text font_size exceeds the coordinate limit.";
  }
  return null;
}

/** Update a single existing node's name, geometry, lock, visibility, style, or text. */
export function updateNodeCommand(input: {
  document: Document;
  pageId: string;
  id: string;
  patch: NodePatch;
}): NodeCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  const node = findNodeOnPage(page, input.id);
  if (!node) {
    return { ok: false, message: `Node ${input.id} is not on this page.` };
  }

  if (input.patch.name !== undefined) {
    if (input.patch.name.trim().length === 0) return { ok: false, message: "Node name is empty." };
  }
  if (input.patch.geometry !== undefined) {
    const error = validateGeometryPatch(input.patch.geometry);
    if (error) return { ok: false, message: error };
  }
  if (input.patch.paint !== undefined) {
    const error = validatePaint(input.patch.paint);
    if (error) return { ok: false, message: error };
  }
  if (input.patch.text !== undefined) {
    const error = validateTextPatch(input.patch.text);
    if (error) return { ok: false, message: error };
  }
  if (input.patch.layout !== undefined) {
    const error = validateLayoutInput(input.patch.layout);
    if (error) return { ok: false, message: error };
  }
  if (
    input.patch.size_mode !== undefined ||
    input.patch.min !== undefined ||
    input.patch.max !== undefined
  ) {
    const error = validateSizingInput(
      {
        size_mode: input.patch.size_mode,
        min: input.patch.min,
        max: input.patch.max,
      },
      node,
    );
    if (error) return { ok: false, message: error };
  }
  if (input.patch.layout_grids !== undefined && input.patch.layout_grids !== null) {
    if (input.patch.layout_grids.length > 0 && node.kind !== "frame") {
      return { ok: false, message: "Layout grids can only be attached to frame layers." };
    }
    const targetWidth = input.patch.geometry?.width ?? node.geometry.width;
    const seen = new Set<string>();
    for (const grid of input.patch.layout_grids) {
      if (seen.has(grid.id.value)) {
        return { ok: false, message: `Duplicate layout grid id ${grid.id.value}.` };
      }
      seen.add(grid.id.value);
      const checked = validateLayoutGridForFrame(targetWidth, grid);
      if (!checked.ok) {
        return { ok: false, message: checked.message };
      }
    }
  }
  if (input.patch.baseline_grid !== undefined && input.patch.baseline_grid !== null) {
    if (node.kind !== "frame") {
      return { ok: false, message: "Baseline grid can only be attached to frame layers." };
    }
    const checked = validateBaselineGridForFrame(input.patch.baseline_grid);
    if (!checked.ok) {
      return { ok: false, message: checked.message };
    }
  }

  return {
    ok: true,
    batch: batch(input.document, [{ kind: "UpdateNode", id: { value: input.id }, patch: input.patch }]),
  };
}

/** Update one geometry field on a canonical, page-ordered multi-selection as a single atomic batch. */
export function updateNodesGeometryCommand(input: {
  document: Document;
  pageId: string;
  ids: readonly string[];
  field: MultiGeometryField;
  value: number;
}): NodeCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  const uniqueIds = [...new Set(input.ids)];
  if (uniqueIds.length === 0) {
    return { ok: false, message: "No layers selected." };
  }
  if (!MULTI_GEOMETRY_FIELDS.includes(input.field)) {
    return { ok: false, message: `Geometry field ${String(input.field)} is not supported.` };
  }

  for (const id of uniqueIds) {
    const node = findNodeOnPage(page, id);
    if (!node) {
      return { ok: false, message: `Node ${id} is not on this page.` };
    }
    const block = selectionBlock(page, id);
    if (!block.ok) {
      return {
        ok: false,
        message: describeSelectionBlock(page, id, block.reason),
      };
    }
    const constraint = geometryFieldBlockReason(page, node, input.field);
    if (constraint) return { ok: false, message: constraint };
    const nextGeometry: Geometry = { ...node.geometry, [input.field]: input.value };
    const error = validateGeometryPatch(nextGeometry);
    if (error) return { ok: false, message: error };
  }

  const selected = new Set(uniqueIds);
  const targets = page.nodes.filter((node) => selected.has(node.id.value));
  if (targets.every((node) => node.geometry[input.field] === input.value)) {
    return { ok: true, batch: batch(input.document, []) };
  }

  const operations: Operation[] = targets.map((node) => ({
    kind: "UpdateNode",
    id: { value: node.id.value },
    patch: { geometry: { ...node.geometry, [input.field]: input.value } },
  }));
  return { ok: true, batch: batch(input.document, operations) };
}

/** Update auto-layout settings (none/row/column/wrap/grid, gap, row_gap, columns, padding, align) via atomic SetLayout. */
export function setLayoutCommand(input: {
  document: Document;
  pageId: string;
  id: string;
  layout: Layout;
}): NodeCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  if (!findNodeOnPage(page, input.id)) {
    return { ok: false, message: `Node ${input.id} is not on this page.` };
  }
  const error = validateLayoutInput(input.layout);
  if (error) return { ok: false, message: error };

  return {
    ok: true,
    batch: setLayoutBatch(input.document, { value: input.id }, input.layout),
  };
}

/** Repaint a single existing node. */
export function setStyleCommand(input: {
  document: Document;
  id: string;
  paint: Paint;
}): NodeCommandResult {
  const page = input.document.manifest.pages.find((item) =>
    item.nodes.some((node) => node.id.value === input.id),
  );
  if (!page) {
    return { ok: false, message: `Node ${input.id} is not in this document.` };
  }
  const error = validatePaint(input.paint);
  if (error) return { ok: false, message: error };

  return {
    ok: true,
    batch: batch(input.document, [{ kind: "SetStyle", id: { value: input.id }, paint: input.paint }]),
  };
}

/** Change the paint order of a node within its siblings (page roots or parent children). */
export function moveNodeOrderCommand(input: {
  document: Document;
  pageId: string;
  id: string;
  newIndex: number;
}): NodeCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  const node = findNodeOnPage(page, input.id);
  if (!node) {
    return { ok: false, message: `Node ${input.id} is not on this page.` };
  }
  if (!Number.isInteger(input.newIndex) || input.newIndex < 0) {
    return { ok: false, message: `Invalid order index ${input.newIndex}.` };
  }

  let container: { value: string }[];
  let parentId: { value: string } | null;
  if (node.parent_id === null) {
    container = page.ordered_root_ids;
    parentId = null;
  } else {
    const parent = findNodeOnPage(page, node.parent_id.value);
    if (!parent) {
      return { ok: false, message: `Parent ${node.parent_id.value} of node ${input.id} is not on this page.` };
    }
    container = parent.children;
    parentId = node.parent_id;
  }

  const currentIndex = container.findIndex((item) => item.value === input.id);
  if (currentIndex < 0) {
    return { ok: false, message: `Node ${input.id} is not listed in its container.` };
  }
  const nextIndex = Math.min(input.newIndex, container.length - 1);
  if (nextIndex === currentIndex) {
    return { ok: true, batch: batch(input.document, []) };
  }

  return {
    ok: true,
    batch: batch(input.document, [{ kind: "MoveNode", id: { value: input.id }, parent_id: parentId, index: nextIndex }]),
  };
}

/** Delete a single existing node (its subtree is removed by the command service). */
export function deleteNodeCommand(input: {
  document: Document;
  pageId: string;
  id: string;
}): NodeCommandResult {
  const page = findPage(input.document, input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  if (!findNodeOnPage(page, input.id)) {
    return { ok: false, message: `Node ${input.id} is not on this page.` };
  }
  return {
    ok: true,
    batch: batch(input.document, [{ kind: "DeleteNode", id: { value: input.id } }]),
  };
}
