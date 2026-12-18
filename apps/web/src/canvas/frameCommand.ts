import {
  createId,
  MAX_COORDINATE,
  PINNED_FONT_ID,
  validateTextBody,
  type Document,
  type Node,
  type Page,
  type Paint,
  type TextBody,
} from "@layouthero/core";
import type { CanvasBatch, Rect } from "./types.ts";

export const DEFAULT_TEXT_FONT_SIZE = 16;

export type FrameCommand =
  | { ok: true; nodeId: string; batch: CanvasBatch }
  | { ok: false; message: string };

export type NodeCommand =
  | { ok: true; nodeId: string; batch: CanvasBatch }
  | { ok: false; message: string };

export function nextFrameName(page: Page): string {
  return nextNodeName(page, "frame");
}

export function nextRectName(page: Page): string {
  return nextNodeName(page, "rect");
}

export function nextEllipseName(page: Page): string {
  return nextNodeName(page, "ellipse");
}

export function nextTextName(page: Page): string {
  return nextNodeName(page, "text");
}

function nextNodeName(page: Page, kind: Node["kind"]): string {
  const count = page.nodes.filter((node) => node.kind === kind).length;
  const label =
    kind === "frame"
      ? "Frame"
      : kind === "ellipse"
        ? "Elipsa"
        : kind === "text"
          ? "Tekst"
          : "Prostokąt";
  return `${label} ${count + 1}`;
}

function defaultPaintForKind(kind: Node["kind"]): Paint {
  if (kind === "text") {
    return { kind: "solid", r: 0, g: 0, b: 0, a: 255 };
  }
  if (kind === "ellipse") {
    return { kind: "solid", r: 59, g: 130, b: 246, a: 255 };
  }
  return { kind: "solid", r: 255, g: 255, b: 255, a: 255 };
}

/**
 * Build a CreateNode batch for a root node.
 * The command service places a parentless node on `pages[0]` only, so other pages are refused
 * instead of writing the node onto the wrong page.
 */
export function createNodeCommand(input: {
  document: Document;
  pageId: string;
  name: string;
  kind: Node["kind"];
  geometry: Rect;
  paint?: Paint;
  text?: TextBody | null;
}): NodeCommand {
  const pages = input.document.manifest.pages;
  if (pages.length === 0) {
    return { ok: false, message: "Document has no pages." };
  }
  const page = pages.find((item) => item.id.value === input.pageId);
  if (!page) {
    return { ok: false, message: `Page ${input.pageId} is not in this document.` };
  }
  if (pages[0]!.id.value !== input.pageId) {
    return {
      ok: false,
      message:
        "A root node can only be created on the first page. The command service places a parentless node on pages[0].",
    };
  }
  const geometryError = validateGeometry(input.geometry);
  if (geometryError) return { ok: false, message: geometryError };
  if (input.name.trim().length === 0) {
    return { ok: false, message: "Node name is empty." };
  }

  let textBody: TextBody | undefined;
  if (input.kind === "text") {
    textBody = input.text ?? {
      characters: "",
      font_size: DEFAULT_TEXT_FONT_SIZE,
      font_id: PINNED_FONT_ID,
    };
    const textError = validateTextBody(textBody);
    if (textError) {
      return { ok: false, message: textError.message };
    }
    if (textBody.font_size > MAX_COORDINATE) {
      return { ok: false, message: "Text font_size exceeds the coordinate limit." };
    }
  } else if (input.text != null) {
    const textError = validateTextBody(input.text);
    if (textError) {
      return { ok: false, message: textError.message };
    }
    textBody = input.text;
  }

  const id = createId();
  const node: Node = {
    id,
    kind: input.kind,
    name: input.name,
    parent_id: null,
    children: [],
    visible: true,
    locked: false,
    geometry: { ...input.geometry, rotation: 0 },
    layout: { kind: "none" },
    size_mode: ["fixed", "fixed"],
    min: [0, 0],
    max: [10000, 10000],
    paint: input.paint ?? defaultPaintForKind(input.kind),
    asset_ref: null,
    component_ref: null,
    overrides: {},
    semantic_role: null,
    ...(textBody !== undefined ? { text: textBody } : {}),
  };

  return {
    ok: true,
    nodeId: id.value,
    batch: {
      expected_revision: input.document.manifest.revision,
      operations: [{ kind: "CreateNode", node }],
    },
  };
}

/**
 * Build a CreateNode batch for a root frame.
 */
export function createFrameCommand(input: {
  document: Document;
  pageId: string;
  name: string;
  geometry: Rect;
}): FrameCommand {
  const built = createNodeCommand({ ...input, kind: "frame" });
  if (!built.ok) return { ok: false, message: built.message };
  return { ok: true, nodeId: built.nodeId, batch: built.batch };
}

/**
 * Build a CreateNode batch for a root rectangle.
 */
export function createRectCommand(input: {
  document: Document;
  pageId: string;
  name: string;
  geometry: Rect;
}): NodeCommand {
  return createNodeCommand({ ...input, kind: "rect" });
}

/**
 * Build a CreateNode batch for a root ellipse.
 */
export function createEllipseCommand(input: {
  document: Document;
  pageId: string;
  name: string;
  geometry: Rect;
  paint?: Paint;
}): NodeCommand {
  return createNodeCommand({ ...input, kind: "ellipse" });
}

/**
 * Build a CreateNode batch for a root text node using the pinned font.
 */
export function createTextCommand(input: {
  document: Document;
  pageId: string;
  name: string;
  geometry: Rect;
  text?: TextBody;
  paint?: Paint;
}): NodeCommand {
  return createNodeCommand({ ...input, kind: "text" });
}

export function validateGeometry(rect: Rect): string | null {
  const values = [rect.x, rect.y, rect.width, rect.height];
  if (values.some((value) => !Number.isFinite(value))) return "Frame geometry is not finite.";
  if (rect.width < 1 || rect.height < 1) return "Frame is smaller than 1 CSS px.";
  if (values.some((value) => Math.abs(value) > MAX_COORDINATE)) {
    return "Frame geometry exceeds the coordinate limit.";
  }
  return null;
}
