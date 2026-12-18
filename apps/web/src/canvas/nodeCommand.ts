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

export type NodeCommandResult =
  | { ok: true; batch: CanvasBatch }
  | { ok: false; message: string };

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

  return {
    ok: true,
    batch: batch(input.document, [{ kind: "UpdateNode", id: { value: input.id }, patch: input.patch }]),
  };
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
