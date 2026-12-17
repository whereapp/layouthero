// LayoutHero document v1 schema — TypeScript canonical model.
// Framework-independent: no DOM, React, SDK, or network imports.

export type FormatVersion = 1;

export const FORMAT_VERSION: FormatVersion = 1;

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
export const MAX_NODE_DEPTH = 64;

export interface Id {
  value: string;
}

export function isValidId(value: string): boolean {
  return value.length > 0 && value.length <= 128;
}

export function createId(): Id {
  return { value: randomUUID() };
}

function randomUUID(): string {
  const s = (): string => Math.floor(Math.random() * 16).toString(16);
  return `${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}-${s()}${s()}${s()}${s()}-4${s()}${s()}${s()}-8${s()}${s()}${s()}-${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}${s()}`;
}

export function parseId(value: string): Id {
  if (!isValidId(value)) {
    throw new Error(`Invalid id: "${value}" (must be 1-128 characters)`);
  }
  return { value };
}

export type NodeKind =
  | "frame"
  | "group"
  | "rect"
  | "ellipse"
  | "text"
  | "image"
  | "instance";

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Geometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export type SizeMode = "fixed" | "fill" | "hug";

export type Alignment = "start" | "center" | "end" | "justify";

export interface LayoutRow {
  kind: "row";
  gap: number;
  padding: Padding;
  align: Alignment;
}

export interface LayoutColumn {
  kind: "column";
  gap: number;
  padding: Padding;
  align: Alignment;
}

export interface LayoutNone {
  kind: "none";
}

export type Layout = LayoutRow | LayoutColumn | LayoutNone;

export interface PaintSolid {
  kind: "solid";
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface PaintNone {
  kind: "none";
}

export type Paint = PaintSolid | PaintNone;

export interface Node {
  id: Id;
  kind: NodeKind;
  name: string;
  parent_id: Id | null;
  children: Id[];
  visible: boolean;
  locked: boolean;
  geometry: Geometry;
  layout: Layout;
  size_mode: [SizeMode, SizeMode];
  min: [number, number];
  max: [number, number];
  paint: Paint;
  asset_ref: string | null;
  component_ref: Id | null;
  overrides: Record<string, unknown>;
  semantic_role: string | null;
}

export interface TokenKindColor {
  kind: "color";
}
export interface TokenKindSpacing {
  kind: "spacing";
}
export interface TokenKindTypography {
  kind: "typography";
}
export interface TokenKindRadius {
  kind: "radius";
}
export type TokenKind = TokenKindColor | TokenKindSpacing | TokenKindTypography | TokenKindRadius;

export interface Token {
  id: Id;
  name: string;
  kind: TokenKind;
  value: unknown;
  alias: Id | null;
}

export interface Component {
  id: Id;
  name: string;
  root_node_id: Id;
  nodes: Node[];
  overrides_whitelist: string[];
}

export interface Page {
  id: Id;
  name: string;
  nodes: Node[];
  ordered_root_ids: Id[];
}

export interface Manifest {
  format_version: FormatVersion;
  document_id: Id;
  project_id: Id;
  title: string;
  created_at: string;
  updated_at: string;
  pages: Page[];
  active_branch: string | null;
  revision: number;
}

export interface Document {
  manifest: Manifest;
  tokens: Token[];
  components: Component[];
}

export class ValidationError extends Error {
  readonly code:
    | "INVALID_ID"
    | "DANGLING_REFERENCE"
    | "HIERARCHY_CYCLE"
    | "DEPTH_EXCEEDED"
    | "NONFINITE_GEOMETRY"
    | "INVALID_DIMENSION"
    | "ALIAS_CYCLE"
    | "UNKNOWN_ALIAS"
    | "OVERSIZED"
    | "DUPLICATE_ID";
  readonly details?: unknown;

  constructor(code: ValidationError["code"], message: string, details?: unknown) {
    super(message);
    this.name = "ValidationError";
    this.code = code;
    this.details = details;
  }
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ValidationError };

function fail(
  code: ValidationError["code"],
  message: string,
  details?: unknown
): ValidationError {
  return new ValidationError(code, message, details);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function validateGeometry(node: Node): ValidationError | null {
  const g = node.geometry;
  for (const [label, v] of [
    ["x", g.x],
    ["y", g.y],
    ["width", g.width],
    ["height", g.height],
    ["rotation", g.rotation],
  ]) {
    if (!isFiniteNumber(v)) {
      return fail("NONFINITE_GEOMETRY", `Non-finite ${label} in geometry of node ${node.id.value}`, {
        nodeId: node.id.value,
        field: label,
      });
    }
  }
  if (g.width < 0 || g.height < 0) {
    return fail(
      "INVALID_DIMENSION",
      `Negative width/height for node ${node.id.value}`,
      { nodeId: node.id.value, field: "width/height" }
    );
  }
  for (const [label, v] of [
    ["min_x", node.min[0]],
    ["min_y", node.min[1]],
    ["max_x", node.max[0]],
    ["max_y", node.max[1]],
  ]) {
    if (!isFiniteNumber(v)) {
      return fail("NONFINITE_GEOMETRY", `Non-finite ${label} for node ${node.id.value}`, {
        nodeId: node.id.value,
        field: label,
      });
    }
    if (v < 0) {
      return fail("INVALID_DIMENSION", `Negative ${label} for node ${node.id.value}`, {
        nodeId: node.id.value,
        field: label,
      });
    }
  }
  return null;
}

export function validate(document: Document): ValidationResult<Document> {
  const json = JSON.stringify(document);
  if (json.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      error: fail("OVERSIZED", `Document exceeds maximum size (${json.length} bytes)`, {
        bytes: json.length,
      }),
    };
  }

  const seenIds = new Set<string>();

  function addId(id: Id): ValidationError | null {
    if (seenIds.has(id.value)) {
      return fail("DUPLICATE_ID", `Duplicate id ${id.value}`, { id: id.value });
    }
    seenIds.add(id.value);
    return null;
  }

  const manifest = document.manifest;
  const manifestErr = addId(manifest.document_id);
  if (manifestErr) return { ok: false, error: manifestErr };
  const manifestErr2 = addId(manifest.project_id);
  if (manifestErr2) return { ok: false, error: manifestErr2 };

  for (const page of manifest.pages) {
    const pageErr = addId(page.id);
    if (pageErr) return { ok: false, error: pageErr };

    const nodesForPage: Node[] = [];
    for (const node of page.nodes) {
      const nodeErr = addId(node.id);
      if (nodeErr) return { ok: false, error: nodeErr };
      nodesForPage.push(node);
    }

    for (const rootId of page.ordered_root_ids) {
      if (!nodesForPage.some((n) => n.id.value === rootId.value)) {
        return {
          ok: false,
          error: fail(
            "DANGLING_REFERENCE",
            `Dangling root reference ${rootId.value} in page ${page.id.value}`,
            { id: rootId.value, pageId: page.id.value }
          ),
        };
      }
    }

    // Walk tree from roots: cycles, depth, dangling refs, geometry.
    const visiting = new Set<string>();
    const walkNode = (id: Id, depth: number): ValidationError | null => {
      if (depth > MAX_NODE_DEPTH) {
        return fail("DEPTH_EXCEEDED", `Node depth exceeds maximum (${MAX_NODE_DEPTH})`, {
          depth,
          id: id.value,
        });
      }
      if (visiting.has(id.value)) {
        return fail("HIERARCHY_CYCLE", `Cycle detected in node hierarchy at ${id.value}`, {
          id: id.value,
        });
      }
      visiting.add(id.value);
      const node = nodesForPage.find((n) => n.id.value === id.value);
      if (!node) {
        return fail("DANGLING_REFERENCE", `Dangling reference ${id.value} in page ${page.id.value}`, {
          id: id.value,
          pageId: page.id.value,
        });
      }
      const geomErr = validateGeometry(node);
      if (geomErr) return geomErr;
      for (const childId of node.children) {
        if (!nodesForPage.some((n) => n.id.value === childId.value)) {
          return fail(
            "DANGLING_REFERENCE",
            `Dangling child reference ${childId.value} in node ${node.id.value}`,
            { id: childId.value, nodeId: node.id.value }
          );
        }
        const childErr = walkNode(childId, depth + 1);
        if (childErr) return childErr;
      }
      visiting.delete(id.value);
      return null;
    };

    for (const rootId of page.ordered_root_ids) {
      const rootErr = walkNode(rootId, 0);
      if (rootErr) return { ok: false, error: rootErr };
    }
  }

  for (const token of document.tokens) {
    const tokenErr = addId(token.id);
    if (tokenErr) return { ok: false, error: tokenErr };
  }

  const tokenMap = new Map<string, Token>();
  for (const token of document.tokens) {
    tokenMap.set(token.id.value, token);
  }

  for (const token of document.tokens) {
    const path = new Set<string>();
    let current: Token | undefined = token;
    while (current?.alias) {
      if (!path.add(current.id.value)) {
        return {
          ok: false,
          error: fail("ALIAS_CYCLE", `Token alias cycle involving ${current.id.value}`, {
            id: current.id.value,
          }),
        };
      }
      const next = tokenMap.get(current.alias.value);
      if (!next) {
        return {
          ok: false,
          error: fail("UNKNOWN_ALIAS", `Unknown token alias ${current.alias.value}`, {
            id: current.alias.value,
          }),
        };
      }
      if (path.has(next.id.value)) {
        return {
          ok: false,
          error: fail("ALIAS_CYCLE", `Token alias cycle involving ${next.id.value}`, {
            id: next.id.value,
          }),
        };
      }
      current = next;
    }
  }

  for (const component of document.components) {
    const compErr = addId(component.id);
    if (compErr) return { ok: false, error: compErr };

    if (!component.nodes.some((n) => n.id.value === component.root_node_id.value)) {
      return {
        ok: false,
        error: fail(
          "DANGLING_REFERENCE",
          `Component root node ${component.root_node_id.value} not found in component ${component.id.value}`,
          { id: component.root_node_id.value, componentId: component.id.value }
        ),
      };
    }

    const compVisiting = new Set<string>();
    const walkComponentNode = (id: Id, depth: number): ValidationError | null => {
      if (depth > MAX_NODE_DEPTH) {
        return fail("DEPTH_EXCEEDED", `Node depth exceeds maximum (${MAX_NODE_DEPTH})`, {
          depth,
          id: id.value,
        });
      }
      if (compVisiting.has(id.value)) {
        return fail("HIERARCHY_CYCLE", `Cycle detected in component node hierarchy at ${id.value}`, {
          id: id.value,
        });
      }
      compVisiting.add(id.value);
      const node = component.nodes.find((n) => n.id.value === id.value);
      if (!node) {
        return fail("DANGLING_REFERENCE", `Dangling reference ${id.value} in component ${component.id.value}`, {
          id: id.value,
          componentId: component.id.value,
        });
      }
      const geomErr = validateGeometry(node);
      if (geomErr) return geomErr;
      for (const childId of node.children) {
        if (!component.nodes.some((n) => n.id.value === childId.value)) {
          return fail(
            "DANGLING_REFERENCE",
            `Dangling child reference ${childId.value} in component node ${node.id.value}`,
            { id: childId.value, nodeId: node.id.value }
          );
        }
        const childErr = walkComponentNode(childId, depth + 1);
        if (childErr) return childErr;
      }
      compVisiting.delete(id.value);
      return null;
    };

    const compRootErr = walkComponentNode(component.root_node_id, 0);
    if (compRootErr) return { ok: false, error: compRootErr };
  }

  return { ok: true, value: document };
}

export function toJson(document: Document): string {
  return JSON.stringify(document);
}

export function fromJson(text: string): Document {
  return JSON.parse(text) as Document;
}

export function roundtrip(document: Document): Document {
  return fromJson(toJson(document));
}

/// Migrate a document from an older format version to the current one.
/// Returns the migrated document, or the document unchanged if already current.
export function migrate(document: Document): Document {
  if (document.manifest.format_version === FORMAT_VERSION) {
    return document;
  }
  // Future migrations go here: each format version gets a migration step.
  // For now, only format v1 exists; anything older is upgraded by setting
  // the version and normalizing any known differences.
  return {
    ...document,
    manifest: {
      ...document.manifest,
      format_version: FORMAT_VERSION,
      revision: document.manifest.revision + 1,
    },
  };
}

export * from "./commands";
