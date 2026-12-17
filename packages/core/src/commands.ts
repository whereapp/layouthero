// Atomic document commands and revision history — M1-03.
// All mutations go through `applyBatch` → `ApplyResult`, with stale-revision
// conflict detection, idempotency replay, undo/redo stacks, and atomic validation.
// Framework-independent: no DOM, React, SDK, or network imports.
import type {
  Document,
  Node,
  Layout,
  Paint,
  SizeMode,
  Geometry,
  Id,
} from "./index";
import { validate } from "./index";

export type Revision = number;
export type UndoRef = number | null;
export type IdempotencyKey = string;

export interface NodePatch {
  name?: string;
  visible?: boolean;
  locked?: boolean;
  geometry?: Geometry;
  layout?: Layout;
  size_mode?: [SizeMode, SizeMode];
  min?: [number, number];
  max?: [number, number];
  paint?: Paint;
  asset_ref?: string | null;
  component_ref?: Id | null;
  semantic_role?: string | null;
}

export interface OperationCreateNode {
  kind: "CreateNode";
  node: Node;
}

export interface OperationUpdateNode {
  kind: "UpdateNode";
  id: Id;
  patch: NodePatch;
}

export interface OperationMoveNode {
  kind: "MoveNode";
  id: Id;
  parent_id: Id | null;
  index?: number;
}

export interface OperationDeleteNode {
  kind: "DeleteNode";
  id: Id;
}

export interface OperationSetLayout {
  kind: "SetLayout";
  id: Id;
  layout: Layout;
}

export interface OperationSetStyle {
  kind: "SetStyle";
  id: Id;
  paint: Paint;
}

export type Operation =
  | OperationCreateNode
  | OperationUpdateNode
  | OperationMoveNode
  | OperationDeleteNode
  | OperationSetLayout
  | OperationSetStyle;

export interface Batch {
  expected_revision: Revision;
  idempotency_key?: IdempotencyKey;
  operations: Operation[];
}

export interface ApplyResult {
  revision: Revision;
  changed_ids: Id[];
  undo_ref: UndoRef;
}

export class CommandError extends Error {
  readonly code:
    | "REVISION_CONFLICT"
    | "VALIDATION"
    | "NODE_NOT_FOUND"
    | "IDEMPOTENCY_MISMATCH"
    | "NOTHING_TO_UNDO"
    | "NOTHING_TO_REDO";
  readonly details?: unknown;

  constructor(
    code: CommandError["code"],
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "CommandError";
    this.code = code;
    this.details = details;
  }
}

export type CommandResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: CommandError };

function commandError(
  code: CommandError["code"],
  message: string,
  details?: unknown
): CommandError {
  return new CommandError(code, message, details);
}

function findNode(doc: Document, id: Id): Node | undefined {
  for (const page of doc.manifest.pages) {
    const n = page.nodes.find((node) => node.id.value === id.value);
    if (n) return n;
  }
  for (const component of doc.components) {
    const n = component.nodes.find((node) => node.id.value === id.value);
    if (n) return n;
  }
  return undefined;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export interface DocumentStoreOptions {
  document: Document;
}

export class DocumentStore {
  current: Document;
  private revision: Revision;
  private past: Document[];
  private future: Document[];
  private idempotent: Map<IdempotencyKey, { revision: Revision; result: ApplyResult }>;

  constructor(options: DocumentStoreOptions) {
    const validation = validate(options.document);
    if (!validation.ok) {
      throw commandError("VALIDATION", `Invalid initial document: ${validation.error.message}`, validation.error.details);
    }
    this.current = options.document;
    this.revision = options.document.manifest.revision;
    this.past = [];
    this.future = [];
    this.idempotent = new Map();
  }

  getRevision(): Revision {
    return this.revision;
  }

  getDocument(): Document {
    return this.current;
  }

  /// Apply a validated batch atomically.
  applyBatch(batch: Batch): CommandResult<ApplyResult> {
    // Idempotency: same key + same expected_revision replays cached result.
    if (batch.idempotency_key) {
      const cached = this.idempotent.get(batch.idempotency_key);
      if (cached) {
        if (cached.revision === batch.expected_revision) {
          return { ok: true, value: cached.result };
        }
        return {
          ok: false,
          error: commandError(
            "IDEMPOTENCY_MISMATCH",
            `Idempotency key mismatch: batch operations differ from cached apply`,
            { key: batch.idempotency_key, expected: batch.expected_revision, current: this.revision }
          ),
        };
      }
    }

    if (batch.expected_revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: expected ${batch.expected_revision}, current ${this.revision}`,
          { expected: batch.expected_revision, current: this.revision }
        ),
      };
    }

    let next: Document;
    let changedIds: Id[] = [];
    try {
      next = deepClone(this.current);
      for (const op of batch.operations) {
        this.applyOperation(next, op, changedIds);
      }
    } catch (err) {
      return {
        ok: false,
        error: commandError(
          "VALIDATION",
          `Batch application failed: ${err instanceof Error ? err.message : String(err)}`,
          { operation: batch.operations.length }
        ),
      };
    }

    const validation = validate(next);
    if (!validation.ok) {
      return {
        ok: false,
        error: commandError("VALIDATION", validation.error.message, validation.error.details),
      };
    }

    const newRevision = this.revision + 1;
    next.manifest.revision = newRevision;
    next.manifest.updated_at = new Date().toISOString();

    // Atomic history: push prior state, clear redo stack.
    this.past.push(this.current);
    this.future = [];
    this.current = next;
    this.revision = newRevision;

    const result: ApplyResult = {
      revision: newRevision,
      changed_ids: changedIds,
      undo_ref: newRevision - 1,
    };
    if (batch.idempotency_key) {
      this.idempotent.set(batch.idempotency_key, { revision: batch.expected_revision, result });
    }
    return { ok: true, value: result };
  }

  /// Undo the last applied batch, publishing a new revision.
  undo(): CommandResult<ApplyResult> {
    const prior = this.past.pop();
    if (!prior) {
      return { ok: false, error: commandError("NOTHING_TO_UNDO", "Nothing to undo") };
    }
    const priorRevision = prior.manifest.revision;
    this.future.push(this.current);
    this.current = prior;
    this.revision = priorRevision;
    return {
      ok: true,
      value: { revision: this.revision, changed_ids: [], undo_ref: null },
    };
  }

  /// Redo the last undone batch.
  redo(): CommandResult<ApplyResult> {
    const next = this.future.pop();
    if (!next) {
      return { ok: false, error: commandError("NOTHING_TO_REDO", "Nothing to redo") };
    }
    const nextRevision = next.manifest.revision;
    this.past.push(this.current);
    this.current = next;
    this.revision = nextRevision;
    return {
      ok: true,
      value: { revision: this.revision, changed_ids: [], undo_ref: null },
    };
  }

  /// Preview a batch without applying it. Returns the proposed revision and changed IDs.
  previewBatch(batch: Batch): CommandResult<{ revision: Revision; changed_ids: Id[]; valid: boolean }> {
    if (batch.expected_revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: expected ${batch.expected_revision}, current ${this.revision}`,
          { expected: batch.expected_revision, current: this.revision }
        ),
      };
    }

    let next: Document;
    let changedIds: Id[] = [];
    try {
      next = deepClone(this.current);
      for (const op of batch.operations) {
        this.applyOperation(next, op, changedIds);
      }
    } catch (err) {
      return {
        ok: false,
        error: commandError(
          "VALIDATION",
          `Preview failed: ${err instanceof Error ? err.message : String(err)}`,
          { operation: batch.operations.length }
        ),
      };
    }

    const validation = validate(next);
    if (!validation.ok) {
      return { ok: false, error: commandError("VALIDATION", validation.error.message, validation.error.details) };
    }

    return {
      ok: true,
      value: { revision: this.revision + 1, changed_ids: changedIds, valid: true },
    };
  }

  private applyOperation(doc: Document, op: Operation, changedIds: Id[]): void {
    switch (op.kind) {
      case "CreateNode": {
        const exists =
          doc.manifest.pages.some((p) => p.nodes.some((n) => n.id.value === op.node.id.value)) ||
          doc.components.some((c) => c.nodes.some((n) => n.id.value === op.node.id.value));
        if (!exists) {
          throw new Error(`Node ${op.node.id.value} not found in document`);
        }
        changedIds.push(op.node.id);
        break;
      }
      case "UpdateNode": {
        const node = findNode(doc, op.id);
        if (!node) {
          throw new Error(`Node ${op.id.value} not found`);
        }
        const patch = op.patch;
        if (patch.name !== undefined) node.name = patch.name;
        if (patch.visible !== undefined) node.visible = patch.visible;
        if (patch.locked !== undefined) node.locked = patch.locked;
        if (patch.geometry !== undefined) node.geometry = patch.geometry;
        if (patch.layout !== undefined) node.layout = patch.layout;
        if (patch.size_mode !== undefined) node.size_mode = patch.size_mode;
        if (patch.min !== undefined) node.min = patch.min;
        if (patch.max !== undefined) node.max = patch.max;
        if (patch.paint !== undefined) node.paint = patch.paint;
        if (patch.asset_ref !== undefined) node.asset_ref = patch.asset_ref;
        if (patch.component_ref !== undefined) node.component_ref = patch.component_ref;
        if (patch.semantic_role !== undefined) node.semantic_role = patch.semantic_role;
        changedIds.push(op.id);
        break;
      }
      case "MoveNode": {
        const node = findNode(doc, op.id);
        if (!node) {
          throw new Error(`Node ${op.id.value} not found`);
        }
        node.parent_id = op.parent_id;
        changedIds.push(op.id);
        break;
      }
      case "DeleteNode": {
        removeReferences(doc, op.id);
        changedIds.push(op.id);
        break;
      }
      case "SetLayout": {
        const node = findNode(doc, op.id);
        if (!node) {
          throw new Error(`Node ${op.id.value} not found`);
        }
        node.layout = op.layout;
        changedIds.push(op.id);
        break;
      }
      case "SetStyle": {
        const node = findNode(doc, op.id);
        if (!node) {
          throw new Error(`Node ${op.id.value} not found`);
        }
        node.paint = op.paint;
        changedIds.push(op.id);
        break;
      }
    }
  }
}

function removeReferences(doc: Document, id: Id): void {
  for (const page of doc.manifest.pages) {
    page.ordered_root_ids = page.ordered_root_ids.filter((r) => r.value !== id.value);
    for (const node of page.nodes) {
      node.children = node.children.filter((c) => c.value !== id.value);
      if (node.parent_id?.value === id.value) {
        node.parent_id = null;
      }
    }
  }
  for (const component of doc.components) {
    component.nodes = component.nodes.filter((n) => n.id.value !== id.value);
    for (const node of component.nodes) {
      node.children = node.children.filter((c) => c.value !== id.value);
      if (node.parent_id?.value === id.value) {
        node.parent_id = null;
      }
    }
  }
}

export interface CommandErrorCodes {
  REVISION_CONFLICT: "REVISION_CONFLICT";
  VALIDATION: "VALIDATION";
  NODE_NOT_FOUND: "NODE_NOT_FOUND";
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH";
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO";
  NOTHING_TO_REDO: "NOTHING_TO_REDO";
}

export const ERROR_CODES: CommandErrorCodes = {
  REVISION_CONFLICT: "REVISION_CONFLICT",
  VALIDATION: "VALIDATION",
  NODE_NOT_FOUND: "NODE_NOT_FOUND",
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH",
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO",
  NOTHING_TO_REDO: "NOTHING_TO_REDO",
};
