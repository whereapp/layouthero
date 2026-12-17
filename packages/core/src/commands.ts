// Atomic document commands and revision history — M1-03.
// All mutations go through `applyBatch` → `ApplyResult` (or `previewBatch` → `PreviewResult`),
// with strict graph validation, stale-revision conflict detection, idempotency replay and
// payload-mismatch checks, actor/permission hooks, locked-node protection, and undo/redo as
// new monotonic revisions. Framework-independent: no DOM, React, SDK, or network imports.
import type {
  Document,
  Node,
  Layout,
  Paint,
  SizeMode,
  Geometry,
  Id,
  TextBody,
  Token,
} from "./index";
import { canonicalJson, validateStrict } from "./index";
import {
  expectedKindForBindingProperty,
  type ArtworkTheme,
  type TokenBindingProperty,
  type TokenBindings,
  type TokenModes,
} from "./tokens";

export type Revision = number;
export type UndoRef = number | null;
export type IdempotencyKey = string;

export type ActorKind = "owner" | "editor" | "viewer" | "ai_agent" | "mcp_tool" | "plugin";
export type PermissionScope = "preview" | "write" | "undo_redo";

export interface Actor {
  id: string;
  kind: ActorKind;
  scopes: PermissionScope[];
}

export function createOwnerActor(id = "local-owner"): Actor {
  return { id, kind: "owner", scopes: ["preview", "write", "undo_redo"] };
}

export function createEditorActor(id: string): Actor {
  return { id, kind: "editor", scopes: ["preview", "write", "undo_redo"] };
}

export function createViewerActor(id: string): Actor {
  return { id, kind: "viewer", scopes: ["preview"] };
}

export function createAiAgentActor(id: string): Actor {
  return { id, kind: "ai_agent", scopes: ["preview", "write"] };
}

export function createMcpToolActor(id: string): Actor {
  return { id, kind: "mcp_tool", scopes: ["preview", "write"] };
}

export interface Approval {
  id: string;
  actor_id: string;
  expected_revision: Revision;
  operations_digest: string;
  single_use: boolean;
}

export type CommandAction = "apply" | "preview" | "undo" | "redo";

export interface PermissionRequest {
  actor: Actor;
  action: CommandAction;
  document_id: Id;
  revision: Revision;
  operations: Operation[];
  target_ids: Id[];
  approval?: Approval;
  operations_digest: string;
}

export type PermissionDecision = { ok: true } | { ok: false; reason: string };
export type PermissionHook = (request: PermissionRequest) => PermissionDecision;

export function defaultPermissionPolicy(request: PermissionRequest): PermissionDecision {
  const { actor, action } = request;
  if (action === "preview") {
    if (!actor.scopes.includes("preview")) {
      return { ok: false, reason: `actor '${actor.id}' lacks preview scope` };
    }
    return { ok: true };
  }
  if (action === "apply") {
    if (!actor.scopes.includes("write")) {
      return { ok: false, reason: `actor '${actor.id}' lacks write scope` };
    }
    if (actor.kind === "owner" || actor.kind === "editor") {
      return { ok: true };
    }
    if (actor.kind === "viewer") {
      return { ok: false, reason: `viewer actor '${actor.id}' cannot apply mutations` };
    }
    const approval = request.approval;
    if (!approval) {
      return {
        ok: false,
        reason: `actor '${actor.id}' (${actor.kind}) requires explicit approval for apply`,
      };
    }
    if (approval.actor_id !== actor.id) {
      return { ok: false, reason: "approval actor_id mismatch" };
    }
    if (approval.expected_revision !== request.revision) {
      return { ok: false, reason: "approval expected_revision mismatch" };
    }
    if (approval.operations_digest !== request.operations_digest) {
      return { ok: false, reason: "approval operations_digest mismatch" };
    }
    return { ok: true };
  }
  // undo / redo
  if (!actor.scopes.includes("undo_redo")) {
    return { ok: false, reason: `actor '${actor.id}' lacks undo_redo scope` };
  }
  if (actor.kind === "owner" || actor.kind === "editor") {
    return { ok: true };
  }
  return {
    ok: false,
    reason: `actor '${actor.id}' (${actor.kind}) is not permitted to perform history operations`,
  };
}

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
  text?: TextBody | null;
  overrides?: Record<string, unknown>;
  token_bindings?: TokenBindings | null;
}

export interface TokenPatch {
  name?: string;
  value?: unknown;
  alias?: Id | null;
  modes?: TokenModes | null;
}

export interface OperationCreateToken {
  kind: "CreateToken";
  token: Token;
}

export interface OperationUpdateToken {
  kind: "UpdateToken";
  id: Id;
  patch: TokenPatch;
}

export interface OperationDeleteToken {
  kind: "DeleteToken";
  id: Id;
}

export interface OperationSetArtworkTheme {
  kind: "SetArtworkTheme";
  theme: ArtworkTheme;
}

export interface OperationBindToken {
  kind: "BindToken";
  node_id: Id;
  property: TokenBindingProperty;
  token_id: Id | null;
  override_key?: string | null;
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
  | OperationSetStyle
  | OperationCreateToken
  | OperationUpdateToken
  | OperationDeleteToken
  | OperationSetArtworkTheme
  | OperationBindToken;

export interface Batch {
  expected_revision: Revision;
  idempotency_key?: IdempotencyKey;
  operations: Operation[];
  actor?: Actor;
  approval?: Approval;
}

export interface ApplyResult {
  revision: Revision;
  changed_ids: Id[];
  undo_ref: UndoRef;
}

export interface PreviewDiff {
  added_ids: Id[];
  removed_ids: Id[];
  modified_ids: Id[];
}

export interface PreviewResult {
  base_revision: Revision;
  revision: Revision;
  changed_ids: Id[];
  valid: boolean;
  diff: PreviewDiff;
}

export class CommandError extends Error {
  readonly code:
    | "REVISION_CONFLICT"
    | "VALIDATION"
    | "NODE_NOT_FOUND"
    | "TOKEN_NOT_FOUND"
    | "IDEMPOTENCY_MISMATCH"
    | "NOTHING_TO_UNDO"
    | "NOTHING_TO_REDO"
    | "FORBIDDEN"
    | "LOCKED";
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

export function operationsDigest(operations: Operation[]): string {
  return canonicalJson(operations);
}

interface ContainerLoc {
  kind: "page" | "component";
  index: number;
}

interface HistoryEntry {
  document: Document;
  target_revision: Revision;
  changed_ids: Id[];
  idempotency_key?: string;
}

interface IdempotencyEntry {
  expected_revision: Revision;
  operations_digest: string;
  result: ApplyResult;
  undone_revision?: Revision;
}

function isUnlockOnlyPatch(patch: NodePatch): boolean {
  return (
    patch.locked === false &&
    patch.name === undefined &&
    patch.visible === undefined &&
    patch.geometry === undefined &&
    patch.layout === undefined &&
    patch.size_mode === undefined &&
    patch.min === undefined &&
    patch.max === undefined &&
    patch.paint === undefined &&
    patch.asset_ref === undefined &&
    patch.component_ref === undefined &&
    patch.semantic_role === undefined &&
    patch.text === undefined &&
    patch.overrides === undefined &&
    patch.token_bindings === undefined
  );
}

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepClone(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    out[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return out as T;
}

function idExistsInDocument(doc: Document, id: Id): boolean {
  if (doc.manifest.document_id.value === id.value || doc.manifest.project_id.value === id.value) {
    return true;
  }
  if (
    doc.manifest.pages.some(
      (p) => p.id.value === id.value || p.nodes.some((n) => n.id.value === id.value)
    )
  ) {
    return true;
  }
  if (doc.tokens.some((t) => t.id.value === id.value)) {
    return true;
  }
  if (
    doc.components.some(
      (c) => c.id.value === id.value || c.nodes.some((n) => n.id.value === id.value)
    )
  ) {
    return true;
  }
  return false;
}

function findNodeContainer(doc: Document, id: Id): ContainerLoc | undefined {
  for (let i = 0; i < doc.manifest.pages.length; i++) {
    if (doc.manifest.pages[i]!.nodes.some((n) => n.id.value === id.value)) {
      return { kind: "page", index: i };
    }
  }
  for (let i = 0; i < doc.components.length; i++) {
    if (doc.components[i]!.nodes.some((n) => n.id.value === id.value)) {
      return { kind: "component", index: i };
    }
  }
  return undefined;
}

function getContainerNodes(doc: Document, loc: ContainerLoc): Node[] {
  return loc.kind === "page"
    ? doc.manifest.pages[loc.index]!.nodes
    : doc.components[loc.index]!.nodes;
}

function findNodeInContainer(doc: Document, loc: ContainerLoc, id: Id): Node | undefined {
  return getContainerNodes(doc, loc).find((n) => n.id.value === id.value);
}

function ensureAncestorsUnlocked(doc: Document, loc: ContainerLoc, id: Id): CommandError | null {
  const visited = new Set<string>();
  let currentParent = findNodeInContainer(doc, loc, id)?.parent_id ?? null;
  while (currentParent !== null) {
    if (visited.has(currentParent.value)) break;
    visited.add(currentParent.value);
    const parentNode = findNodeInContainer(doc, loc, currentParent);
    if (!parentNode) break;
    if (parentNode.locked) {
      return commandError("LOCKED", `Node ${parentNode.id.value} is locked`, {
        id: parentNode.id.value,
      });
    }
    currentParent = parentNode.parent_id;
  }
  return null;
}

function ensureUnlocked(doc: Document, loc: ContainerLoc, id: Id): CommandError | null {
  const node = findNodeInContainer(doc, loc, id);
  if (node && node.locked) {
    return commandError("LOCKED", `Node ${id.value} is locked`, { id: id.value });
  }
  return ensureAncestorsUnlocked(doc, loc, id);
}

function isAncestorInContainer(
  doc: Document,
  loc: ContainerLoc,
  candidateAncestor: Id,
  nodeId: Id
): boolean {
  const visited = new Set<string>();
  let current: Id | null = nodeId;
  while (current !== null) {
    if (current.value === candidateAncestor.value) return true;
    if (visited.has(current.value)) break;
    visited.add(current.value);
    current = findNodeInContainer(doc, loc, current)?.parent_id ?? null;
  }
  return false;
}

function detachFromParentOrRoots(
  doc: Document,
  loc: ContainerLoc,
  id: Id,
  oldParentId: Id | null
): void {
  if (oldParentId !== null) {
    const parent = findNodeInContainer(doc, loc, oldParentId);
    if (parent) {
      parent.children = parent.children.filter((c) => c.value !== id.value);
    }
  } else if (loc.kind === "page") {
    const page = doc.manifest.pages[loc.index]!;
    page.ordered_root_ids = page.ordered_root_ids.filter((r) => r.value !== id.value);
  }
}

function insertChildAt(
  doc: Document,
  loc: ContainerLoc,
  parentId: Id,
  childId: Id,
  index?: number
): void {
  const parent = findNodeInContainer(doc, loc, parentId);
  if (!parent) return;
  parent.children = parent.children.filter((c) => c.value !== childId.value);
  const pos = index === undefined ? parent.children.length : Math.min(index, parent.children.length);
  parent.children.splice(pos, 0, childId);
}

function collectSubtreeIds(doc: Document, loc: ContainerLoc, rootId: Id): Id[] {
  const result: Id[] = [];
  const visited = new Set<string>();
  const stack: Id[] = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id.value)) continue;
    visited.add(id.value);
    result.push(id);
    const node = findNodeInContainer(doc, loc, id);
    if (node) {
      for (let i = node.children.length - 1; i >= 0; i--) {
        stack.push(node.children[i]!);
      }
    }
  }
  return result;
}

function collectAllNodeIds(doc: Document): Set<string> {
  const ids = new Set<string>();
  for (const page of doc.manifest.pages) {
    for (const node of page.nodes) {
      ids.add(node.id.value);
    }
  }
  for (const comp of doc.components) {
    for (const node of comp.nodes) {
      ids.add(node.id.value);
    }
  }
  return ids;
}

function collectNodesMap(doc: Document): Map<string, Node> {
  const map = new Map<string, Node>();
  for (const page of doc.manifest.pages) {
    for (const node of page.nodes) {
      map.set(node.id.value, node);
    }
  }
  for (const comp of doc.components) {
    for (const node of comp.nodes) {
      map.set(node.id.value, node);
    }
  }
  return map;
}

function computePreviewDiff(prev: Document, next: Document): PreviewDiff {
  const prevMap = collectNodesMap(prev);
  const nextMap = collectNodesMap(next);
  const added_ids: Id[] = [];
  const removed_ids: Id[] = [];
  const modified_ids: Id[] = [];

  for (const [idStr, nextNode] of nextMap.entries()) {
    const prevNode = prevMap.get(idStr);
    if (!prevNode) {
      added_ids.push(nextNode.id);
    } else if (canonicalJson(prevNode) !== canonicalJson(nextNode)) {
      modified_ids.push(nextNode.id);
    }
  }
  for (const [idStr, prevNode] of prevMap.entries()) {
    if (!nextMap.has(idStr)) {
      removed_ids.push(prevNode.id);
    }
  }
  const prevTokens = new Map(prev.tokens.map((t) => [t.id.value, t]));
  const nextTokens = new Map(next.tokens.map((t) => [t.id.value, t]));
  for (const [idStr, nextTok] of nextTokens.entries()) {
    const prevTok = prevTokens.get(idStr);
    if (!prevTok) {
      added_ids.push(nextTok.id);
    } else if (canonicalJson(prevTok) !== canonicalJson(nextTok)) {
      modified_ids.push(nextTok.id);
    }
  }
  for (const [idStr, prevTok] of prevTokens.entries()) {
    if (!nextTokens.has(idStr)) {
      removed_ids.push(prevTok.id);
    }
  }
  if ((prev.manifest.artwork_theme ?? "light") !== (next.manifest.artwork_theme ?? "light")) {
    modified_ids.push(next.manifest.document_id);
  }
  return { added_ids, removed_ids, modified_ids };
}

function collectTargetIds(operations: Operation[]): Id[] {
  return operations.map((op) => {
    switch (op.kind) {
      case "CreateNode":
        return op.node.id;
      case "CreateToken":
        return op.token.id;
      case "BindToken":
        return op.node_id;
      case "SetArtworkTheme":
        return { value: "artwork-theme" };
      default:
        return op.id;
    }
  });
}

export interface DocumentStoreOptions {
  document: Document;
  defaultActor?: Actor;
  permissionHook?: PermissionHook;
}

export interface UndoRedoOptions {
  expected_revision?: Revision;
  undo_ref?: UndoRef;
  actor?: Actor;
}

export interface RestoreOptions {
  expected_revision: Revision;
  target_revision: Revision;
  actor?: Actor;
}

export class DocumentStore {
  private currentDoc: Document;
  private revision: Revision;
  private past: HistoryEntry[];
  private future: HistoryEntry[];
  private idempotent: Map<string, IdempotencyEntry>;
  private deletedIds: Set<string>;
  private consumedApprovals: Set<string>;
  private defaultActor: Actor;
  private permissionHook: PermissionHook;

  constructor(options: DocumentStoreOptions) {
    const initial = deepClone(options.document);
    const validation = validateStrict(initial);
    if (!validation.ok) {
      throw commandError(
        "VALIDATION",
        `Invalid initial document: ${validation.error.message}`,
        validation.error.details
      );
    }
    this.currentDoc = initial;
    this.revision = initial.manifest.revision;
    this.past = [];
    this.future = [];
    this.idempotent = new Map();
    this.deletedIds = new Set();
    this.consumedApprovals = new Set();
    this.defaultActor = options.defaultActor
      ? deepClone(options.defaultActor)
      : createOwnerActor("local-owner");
    this.permissionHook = options.permissionHook ?? defaultPermissionPolicy;
  }

  get current(): Document {
    return this.getDocument();
  }

  getRevision(): Revision {
    return this.revision;
  }

  getDocument(): Document {
    return deepClone(this.currentDoc);
  }

  setPermissionHook(hook: PermissionHook): void {
    this.permissionHook = hook;
  }

  setDefaultActor(actor: Actor): void {
    this.defaultActor = deepClone(actor);
  }

  /// Apply a validated batch atomically.
  applyBatch(
    batch: Batch,
    actorOverride?: Actor,
    approvalOverride?: Approval
  ): CommandResult<ApplyResult> {
    const actor = deepClone(actorOverride ?? batch.actor ?? this.defaultActor);
    const approval = approvalOverride
      ? deepClone(approvalOverride)
      : batch.approval
        ? deepClone(batch.approval)
        : undefined;
    const operations = deepClone(batch.operations);
    const digest = operationsDigest(operations);

    let cacheKey: string | undefined;
    if (batch.idempotency_key !== undefined) {
      if (batch.idempotency_key.length === 0) {
        return {
          ok: false,
          error: commandError("VALIDATION", "idempotency_key cannot be empty"),
        };
      }
      cacheKey = `${actor.id}\0${batch.idempotency_key}`;
      const cached = this.idempotent.get(cacheKey);
      if (cached) {
        if (cached.expected_revision === batch.expected_revision) {
          if (cached.operations_digest !== digest) {
            return {
              ok: false,
              error: commandError(
                "IDEMPOTENCY_MISMATCH",
                "Idempotency key mismatch: batch operations differ from cached apply",
                { key: batch.idempotency_key, expected: batch.expected_revision, current: this.revision }
              ),
            };
          }
          if (cached.undone_revision !== undefined) {
            return {
              ok: false,
              error: commandError(
                "REVISION_CONFLICT",
                `Revision conflict: cached batch for idempotency_key '${batch.idempotency_key}' was undone at revision ${cached.undone_revision}`,
                {
                  key: batch.idempotency_key,
                  expected: batch.expected_revision,
                  current: this.revision,
                  undone_revision: cached.undone_revision,
                }
              ),
            };
          }
          return { ok: true, value: deepClone(cached.result) };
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
        return {
          ok: false,
          error: commandError(
            "IDEMPOTENCY_MISMATCH",
            "Idempotency key mismatch: key already used at another revision",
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

    if (this.currentDoc.manifest.revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`,
          { expected: this.revision, current: this.currentDoc.manifest.revision }
        ),
      };
    }

    if (approval?.single_use && this.consumedApprovals.has(approval.id)) {
      return {
        ok: false,
        error: commandError("FORBIDDEN", `Approval '${approval.id}' has already been consumed`, {
          approvalId: approval.id,
        }),
      };
    }

    const authErr = this.authorize(actor, "apply", operations, approval, digest);
    if (authErr) {
      return { ok: false, error: authErr };
    }

    const staged = this.stageBatch(operations);
    if (!staged.ok) return staged;

    const { next, changedIds } = staged.value;
    if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) {
      return {
        ok: false,
        error: commandError("VALIDATION", "Revision overflow"),
      };
    }

    const newRevision = this.revision + 1;
    const priorRevision = this.revision;
    next.manifest.revision = newRevision;
    next.manifest.updated_at = new Date().toISOString();

    this.updateDeletedIds(this.currentDoc, next);
    if (approval?.single_use) {
      this.consumedApprovals.add(approval.id);
    }

    this.past.push({
      document: deepClone(this.currentDoc),
      target_revision: priorRevision,
      changed_ids: deepClone(changedIds),
      idempotency_key: cacheKey,
    });
    this.future = [];
    this.currentDoc = next;
    this.revision = newRevision;

    const result: ApplyResult = {
      revision: newRevision,
      changed_ids: deepClone(changedIds),
      undo_ref: priorRevision,
    };
    if (cacheKey !== undefined) {
      this.idempotent.set(cacheKey, {
        expected_revision: batch.expected_revision,
        operations_digest: digest,
        result: deepClone(result),
        undone_revision: undefined,
      });
    }
    return { ok: true, value: deepClone(result) };
  }

  /// Preview a batch without mutating the store. Returns proposed revision, changed IDs, and diff.
  previewBatch(batch: Batch, actorOverride?: Actor): CommandResult<PreviewResult> {
    const actor = deepClone(actorOverride ?? batch.actor ?? this.defaultActor);
    const operations = deepClone(batch.operations);
    const digest = operationsDigest(operations);
    const authErr = this.authorize(actor, "preview", operations, undefined, digest);
    if (authErr) {
      return { ok: false, error: authErr };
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

    if (this.currentDoc.manifest.revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`,
          { expected: this.revision, current: this.currentDoc.manifest.revision }
        ),
      };
    }

    const staged = this.stageBatch(operations);
    if (!staged.ok) return staged;

    const { next, changedIds } = staged.value;
    const diff = computePreviewDiff(this.currentDoc, next);

    return {
      ok: true,
      value: deepClone({
        base_revision: this.revision,
        revision: this.revision + 1,
        changed_ids: changedIds,
        valid: true,
        diff,
      }),
    };
  }

  /// Undo the last applied batch, publishing a new monotonic revision.
  undo(options?: UndoRedoOptions): CommandResult<ApplyResult> {
    const actor = deepClone(options?.actor ?? this.defaultActor);
    const authErr = this.authorize(actor, "undo", [], undefined, "");
    if (authErr) return { ok: false, error: authErr };

    if (options?.expected_revision !== undefined && options.expected_revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`,
          { expected: options.expected_revision, current: this.revision }
        ),
      };
    }

    if (this.currentDoc.manifest.revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`,
          { expected: this.revision, current: this.currentDoc.manifest.revision }
        ),
      };
    }

    const top = this.past[this.past.length - 1];
    if (!top) {
      return { ok: false, error: commandError("NOTHING_TO_UNDO", "Nothing to undo") };
    }
    if (options?.undo_ref !== undefined && top.target_revision !== options.undo_ref) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Undo conflict: undo_ref ${options.undo_ref} superseded by newer edits at revision ${this.revision}`,
          { undo_ref: options.undo_ref, current: this.revision }
        ),
      };
    }
    if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) {
      return {
        ok: false,
        error: commandError("VALIDATION", "Revision overflow"),
      };
    }

    const entry = this.past.pop()!;
    if (entry.document.manifest.revision !== entry.target_revision) {
      this.past.push(entry);
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `History revision mismatch: expected ${entry.target_revision}, found ${entry.document.manifest.revision}`,
          { expected: entry.target_revision, current: entry.document.manifest.revision }
        ),
      };
    }

    const newRevision = this.revision + 1;
    const next = deepClone(entry.document);
    next.manifest.revision = newRevision;
    next.manifest.updated_at = new Date().toISOString();

    const validation = validateStrict(next);
    if (!validation.ok) {
      this.past.push(entry);
      return {
        ok: false,
        error: commandError("VALIDATION", validation.error.message, validation.error.details),
      };
    }

    const priorRevision = this.revision;
    this.updateDeletedIds(this.currentDoc, next);
    if (entry.idempotency_key !== undefined) {
      const cached = this.idempotent.get(entry.idempotency_key);
      if (cached) {
        cached.undone_revision = newRevision;
      }
    }
    this.future.push({
      document: deepClone(this.currentDoc),
      target_revision: priorRevision,
      changed_ids: deepClone(entry.changed_ids),
      idempotency_key: entry.idempotency_key,
    });
    this.currentDoc = next;
    this.revision = newRevision;

    return {
      ok: true,
      value: {
        revision: newRevision,
        changed_ids: deepClone(entry.changed_ids),
        undo_ref: entry.target_revision,
      },
    };
  }

  /// Redo the last undone batch, publishing a new monotonic revision.
  redo(options?: UndoRedoOptions): CommandResult<ApplyResult> {
    const actor = deepClone(options?.actor ?? this.defaultActor);
    const authErr = this.authorize(actor, "redo", [], undefined, "");
    if (authErr) return { ok: false, error: authErr };

    if (options?.expected_revision !== undefined && options.expected_revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`,
          { expected: options.expected_revision, current: this.revision }
        ),
      };
    }

    if (this.currentDoc.manifest.revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`,
          { expected: this.revision, current: this.currentDoc.manifest.revision }
        ),
      };
    }
    if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) {
      return {
        ok: false,
        error: commandError("VALIDATION", "Revision overflow"),
      };
    }

    const entry = this.future.pop();
    if (!entry) {
      return { ok: false, error: commandError("NOTHING_TO_REDO", "Nothing to redo") };
    }
    if (entry.document.manifest.revision !== entry.target_revision) {
      this.future.push(entry);
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `History revision mismatch: expected ${entry.target_revision}, found ${entry.document.manifest.revision}`,
          { expected: entry.target_revision, current: entry.document.manifest.revision }
        ),
      };
    }

    const newRevision = this.revision + 1;
    const next = deepClone(entry.document);
    next.manifest.revision = newRevision;
    next.manifest.updated_at = new Date().toISOString();

    const validation = validateStrict(next);
    if (!validation.ok) {
      this.future.push(entry);
      return {
        ok: false,
        error: commandError("VALIDATION", validation.error.message, validation.error.details),
      };
    }

    const priorRevision = this.revision;
    this.updateDeletedIds(this.currentDoc, next);
    if (entry.idempotency_key !== undefined) {
      const cached = this.idempotent.get(entry.idempotency_key);
      if (cached) {
        cached.undone_revision = undefined;
      }
    }
    this.past.push({
      document: deepClone(this.currentDoc),
      target_revision: priorRevision,
      changed_ids: deepClone(entry.changed_ids),
      idempotency_key: entry.idempotency_key,
    });
    this.currentDoc = next;
    this.revision = newRevision;

    return {
      ok: true,
      value: {
        revision: newRevision,
        changed_ids: deepClone(entry.changed_ids),
        undo_ref: entry.target_revision,
      },
    };
  }

  /// Publish one older in-memory snapshot as a single new revision.
  /// The previous history stays on the undo stack, so one undo returns to the pre-restore document.
  restore(options: RestoreOptions): CommandResult<ApplyResult> {
    const actor = deepClone(options.actor ?? this.defaultActor);
    const authErr = this.authorize(actor, "undo", [], undefined, "");
    if (authErr) return { ok: false, error: authErr };

    if (options.expected_revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`,
          { expected: options.expected_revision, current: this.revision }
        ),
      };
    }

    if (this.currentDoc.manifest.revision !== this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`,
          { expected: this.revision, current: this.currentDoc.manifest.revision }
        ),
      };
    }

    if (options.target_revision === this.revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `Revision conflict: restore target ${options.target_revision} is the current revision`,
          { expected: options.target_revision, current: this.revision }
        ),
      };
    }

    if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) {
      return {
        ok: false,
        error: commandError("VALIDATION", "Revision overflow"),
      };
    }

    const source = this.findHistorySnapshot(options.target_revision);
    if (!source) {
      return {
        ok: false,
        error: commandError(
          "NOTHING_TO_UNDO",
          `Nothing to restore for revision ${options.target_revision}`
        ),
      };
    }
    if (source.document.manifest.revision !== source.target_revision) {
      return {
        ok: false,
        error: commandError(
          "REVISION_CONFLICT",
          `History revision mismatch: expected ${source.target_revision}, found ${source.document.manifest.revision}`,
          { expected: source.target_revision, current: source.document.manifest.revision }
        ),
      };
    }

    const newRevision = this.revision + 1;
    const next = deepClone(source.document);
    next.manifest.revision = newRevision;
    next.manifest.updated_at = new Date().toISOString();

    const validation = validateStrict(next);
    if (!validation.ok) {
      return {
        ok: false,
        error: commandError("VALIDATION", validation.error.message, validation.error.details),
      };
    }

    const priorRevision = this.revision;
    const diff = computePreviewDiff(this.currentDoc, next);
    const changedIds = [...diff.added_ids, ...diff.removed_ids, ...diff.modified_ids];
    this.updateDeletedIds(this.currentDoc, next);
    this.past.push({
      document: deepClone(this.currentDoc),
      target_revision: priorRevision,
      changed_ids: deepClone(changedIds),
    });
    this.future = [];
    this.currentDoc = next;
    this.revision = newRevision;

    return {
      ok: true,
      value: {
        revision: newRevision,
        changed_ids: deepClone(changedIds),
        undo_ref: source.target_revision,
      },
    };
  }

  private findHistorySnapshot(target: Revision): HistoryEntry | null {
    for (let i = this.past.length - 1; i >= 0; i -= 1) {
      const entry = this.past[i];
      if (entry?.target_revision === target) return entry;
    }
    for (let i = this.future.length - 1; i >= 0; i -= 1) {
      const entry = this.future[i];
      if (entry?.target_revision === target) return entry;
    }
    return null;
  }

  private authorize(
    actor: Actor,
    action: CommandAction,
    operations: Operation[],
    approval: Approval | undefined,
    digest: string
  ): CommandError | null {
    const decision = this.permissionHook({
      actor: deepClone(actor),
      action,
      document_id: deepClone(this.currentDoc.manifest.document_id),
      revision: this.revision,
      operations: deepClone(operations),
      target_ids: deepClone(collectTargetIds(operations)),
      approval: approval ? deepClone(approval) : undefined,
      operations_digest: digest,
    });
    if (!decision.ok) {
      return commandError("FORBIDDEN", decision.reason, { actorId: actor.id, action });
    }
    return null;
  }

  private stageBatch(
    operations: Operation[]
  ): CommandResult<{ next: Document; changedIds: Id[] }> {
    const next = deepClone(this.currentDoc);
    const changedIds: Id[] = [];
    const batchDeleted = new Set(this.deletedIds);

    for (const op of operations) {
      const opErr = this.applyOperation(next, op, changedIds, batchDeleted);
      if (opErr) {
        return { ok: false, error: opErr };
      }
    }

    const validation = validateStrict(next);
    if (!validation.ok) {
      return {
        ok: false,
        error: commandError("VALIDATION", validation.error.message, validation.error.details),
      };
    }

    return { ok: true, value: { next, changedIds } };
  }

  private updateDeletedIds(prev: Document, next: Document): void {
    const prevIds = collectAllNodeIds(prev);
    const nextIds = collectAllNodeIds(next);
    for (const id of prevIds) {
      if (!nextIds.has(id)) {
        this.deletedIds.add(id);
      }
    }
    for (const id of nextIds) {
      this.deletedIds.delete(id);
    }
  }

  private applyOperation(
    doc: Document,
    op: Operation,
    changedIds: Id[],
    batchDeleted: Set<string>
  ): CommandError | null {
    switch (op.kind) {
      case "CreateNode": {
        if (idExistsInDocument(doc, op.node.id) || batchDeleted.has(op.node.id.value)) {
          return commandError(
            "VALIDATION",
            `Duplicate or deleted node id ${op.node.id.value}`,
            { id: op.node.id.value }
          );
        }
        const newNode = deepClone(op.node);
        if (newNode.parent_id !== null) {
          const loc = findNodeContainer(doc, newNode.parent_id);
          if (!loc) {
            return commandError(
              "NODE_NOT_FOUND",
              `Parent node ${newNode.parent_id.value} not found`,
              { id: newNode.parent_id.value }
            );
          }
          const lockErr = ensureUnlocked(doc, loc, newNode.parent_id);
          if (lockErr) return lockErr;

          getContainerNodes(doc, loc).push(newNode);
          const parent = findNodeInContainer(doc, loc, newNode.parent_id);
          if (parent && !parent.children.some((c) => c.value === newNode.id.value)) {
            parent.children.push(deepClone(newNode.id));
          }
        } else {
          if (doc.manifest.pages.length === 0) {
            return commandError("VALIDATION", "Document has no pages");
          }
          const page = doc.manifest.pages[0]!;
          page.nodes.push(newNode);
          if (!page.ordered_root_ids.some((r) => r.value === newNode.id.value)) {
            page.ordered_root_ids.push(deepClone(newNode.id));
          }
        }
        changedIds.push(deepClone(newNode.id));
        return null;
      }
      case "UpdateNode": {
        const loc = findNodeContainer(doc, op.id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
        }
        const lockErr = isUnlockOnlyPatch(op.patch)
          ? ensureAncestorsUnlocked(doc, loc, op.id)
          : ensureUnlocked(doc, loc, op.id);
        if (lockErr) return lockErr;

        const node = findNodeInContainer(doc, loc, op.id)!;
        const patch = deepClone(op.patch);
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
        if (patch.text !== undefined) node.text = patch.text;
        if (patch.overrides !== undefined) node.overrides = patch.overrides;
        if (patch.token_bindings !== undefined) {
          node.token_bindings = patch.token_bindings === null ? undefined : patch.token_bindings;
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "MoveNode": {
        if (op.index !== undefined && (!Number.isInteger(op.index) || op.index < 0)) {
          return commandError("VALIDATION", `Invalid move index ${op.index}`, { index: op.index });
        }
        const srcLoc = findNodeContainer(doc, op.id);
        if (!srcLoc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
        }
        const lockErr = ensureUnlocked(doc, srcLoc, op.id);
        if (lockErr) return lockErr;

        if (
          srcLoc.kind === "component" &&
          doc.components[srcLoc.index]!.root_node_id.value === op.id.value
        ) {
          return commandError(
            "VALIDATION",
            `Cannot move component root node ${op.id.value}`,
            { id: op.id.value }
          );
        }

        const oldParentId = findNodeInContainer(doc, srcLoc, op.id)?.parent_id ?? null;

        if (op.parent_id !== null) {
          if (op.parent_id.value === op.id.value) {
            return commandError("VALIDATION", `Cannot move node ${op.id.value} into itself`, {
              id: op.id.value,
            });
          }
          const dstLoc = findNodeContainer(doc, op.parent_id);
          if (!dstLoc) {
            return commandError(
              "NODE_NOT_FOUND",
              `Target parent ${op.parent_id.value} not found`,
              { id: op.parent_id.value }
            );
          }
          const dstLockErr = ensureUnlocked(doc, dstLoc, op.parent_id);
          if (dstLockErr) return dstLockErr;

          if (srcLoc.kind === "page" && dstLoc.kind === "page" && srcLoc.index !== dstLoc.index) {
            if (isAncestorInContainer(doc, srcLoc, op.id, op.parent_id)) {
              return commandError("VALIDATION", `Move would create hierarchy cycle`, {
                id: op.id.value,
              });
            }
            detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
            const subtreeIds = collectSubtreeIds(doc, srcLoc, op.id);
            const subtreeSet = new Set(subtreeIds.map((s) => s.value));
            const srcPage = doc.manifest.pages[srcLoc.index]!;
            const dstPage = doc.manifest.pages[dstLoc.index]!;
            const movedNodes: Node[] = [];
            const remaining: Node[] = [];
            for (const n of srcPage.nodes) {
              if (subtreeSet.has(n.id.value)) {
                movedNodes.push(n);
              } else {
                remaining.push(n);
              }
            }
            srcPage.nodes = remaining;
            dstPage.nodes.push(...movedNodes);
            const movedNode = findNodeInContainer(doc, dstLoc, op.id);
            if (movedNode) movedNode.parent_id = deepClone(op.parent_id);
            insertChildAt(doc, dstLoc, op.parent_id, deepClone(op.id), op.index);
          } else if (srcLoc.kind === dstLoc.kind && srcLoc.index === dstLoc.index) {
            if (isAncestorInContainer(doc, dstLoc, op.id, op.parent_id)) {
              return commandError("VALIDATION", `Move would create hierarchy cycle`, {
                id: op.id.value,
              });
            }
            detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
            const node = findNodeInContainer(doc, srcLoc, op.id);
            if (node) node.parent_id = deepClone(op.parent_id);
            insertChildAt(doc, dstLoc, op.parent_id, deepClone(op.id), op.index);
          } else {
            return commandError(
              "VALIDATION",
              `Cannot move node ${op.id.value} across page/component boundary`,
              { id: op.id.value }
            );
          }
        } else {
          if (srcLoc.kind === "component") {
            return commandError(
              "VALIDATION",
              `Cannot move component node ${op.id.value} to page roots`,
              { id: op.id.value }
            );
          }
          detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
          const node = findNodeInContainer(doc, srcLoc, op.id);
          if (node) node.parent_id = null;
          const page = doc.manifest.pages[srcLoc.index]!;
          const pos =
            op.index === undefined
              ? page.ordered_root_ids.length
              : Math.min(op.index, page.ordered_root_ids.length);
          page.ordered_root_ids.splice(pos, 0, deepClone(op.id));
        }

        changedIds.push(deepClone(op.id));
        return null;
      }
      case "DeleteNode": {
        const loc = findNodeContainer(doc, op.id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
        }
        if (
          loc.kind === "component" &&
          doc.components[loc.index]!.root_node_id.value === op.id.value
        ) {
          return commandError(
            "VALIDATION",
            `Cannot delete component root node ${op.id.value}`,
            { id: op.id.value }
          );
        }
        const lockErr = ensureUnlocked(doc, loc, op.id);
        if (lockErr) return lockErr;

        const subtreeIds = collectSubtreeIds(doc, loc, op.id);
        for (const subId of subtreeIds) {
          const subNode = findNodeInContainer(doc, loc, subId);
          if (subNode?.locked) {
            return commandError("LOCKED", `Subtree node ${subId.value} is locked`, {
              id: subId.value,
            });
          }
        }

        const parentId = findNodeInContainer(doc, loc, op.id)?.parent_id ?? null;
        detachFromParentOrRoots(doc, loc, op.id, parentId);

        const subtreeSet = new Set(subtreeIds.map((s) => s.value));
        if (loc.kind === "page") {
          doc.manifest.pages[loc.index]!.nodes = doc.manifest.pages[loc.index]!.nodes.filter(
            (n) => !subtreeSet.has(n.id.value)
          );
        } else {
          doc.components[loc.index]!.nodes = doc.components[loc.index]!.nodes.filter(
            (n) => !subtreeSet.has(n.id.value)
          );
        }

        for (const deletedId of subtreeIds) {
          batchDeleted.add(deletedId.value);
          changedIds.push(deepClone(deletedId));
        }
        return null;
      }
      case "SetLayout": {
        const loc = findNodeContainer(doc, op.id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
        }
        const lockErr = ensureUnlocked(doc, loc, op.id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.id)!;
        node.layout = deepClone(op.layout);
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "SetStyle": {
        const loc = findNodeContainer(doc, op.id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
        }
        const lockErr = ensureUnlocked(doc, loc, op.id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.id)!;
        node.paint = deepClone(op.paint);
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "CreateToken": {
        if (idExistsInDocument(doc, op.token.id)) {
          return commandError("VALIDATION", `Duplicate token id ${op.token.id.value}`, {
            id: op.token.id.value,
          });
        }
        const nextToken = deepClone(op.token);
        doc.tokens.push(nextToken);
        changedIds.push(deepClone(nextToken.id));
        return null;
      }
      case "UpdateToken": {
        const token = doc.tokens.find((t) => t.id.value === op.id.value);
        if (!token) {
          return commandError("TOKEN_NOT_FOUND", `Token ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        const patch = deepClone(op.patch);
        if (patch.name !== undefined) token.name = patch.name;
        if (patch.value !== undefined) token.value = patch.value;
        if (patch.alias !== undefined) token.alias = patch.alias;
        if (patch.modes !== undefined) {
          if (
            patch.modes === null ||
            (patch.modes.light === undefined && patch.modes.dark === undefined)
          ) {
            delete token.modes;
          } else {
            token.modes = patch.modes;
          }
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "DeleteToken": {
        const index = doc.tokens.findIndex((t) => t.id.value === op.id.value);
        if (index < 0) {
          return commandError("TOKEN_NOT_FOUND", `Token ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        doc.tokens.splice(index, 1);
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "SetArtworkTheme": {
        doc.manifest.artwork_theme = op.theme;
        changedIds.push(deepClone(doc.manifest.document_id));
        return null;
      }
      case "BindToken": {
        const loc = findNodeContainer(doc, op.node_id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.node_id.value} not found`, {
            id: op.node_id.value,
          });
        }
        const lockErr = ensureUnlocked(doc, loc, op.node_id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.node_id)!;
        if (op.token_id !== null) {
          const targetToken = doc.tokens.find((t) => t.id.value === op.token_id!.value);
          if (!targetToken) {
            return commandError("TOKEN_NOT_FOUND", `Token ${op.token_id.value} not found`, {
              id: op.token_id.value,
            });
          }
          const expectedKind = expectedKindForBindingProperty(op.property);
          if (targetToken.kind.kind !== expectedKind) {
            return commandError(
              "VALIDATION",
              `Property '${op.property}' requires ${expectedKind} token, got ${targetToken.kind.kind}`,
              { tokenId: op.token_id.value, property: op.property }
            );
          }
        }
        if (op.override_key && op.override_key.trim().length > 0) {
          const key = op.override_key.trim();
          if (op.token_id === null) {
            delete node.overrides[key];
          } else {
            node.overrides[key] = { token_id: op.token_id.value };
          }
        } else {
          const bindings: TokenBindings = { ...(node.token_bindings ?? {}) };
          if (op.token_id === null) {
            delete bindings[op.property];
          } else {
            bindings[op.property] = deepClone(op.token_id);
          }
          if (
            !bindings.fill &&
            !bindings.typography &&
            !bindings.gap &&
            !bindings.padding &&
            !bindings.radius
          ) {
            delete node.token_bindings;
          } else {
            node.token_bindings = bindings;
          }
        }
        changedIds.push(deepClone(op.node_id));
        return null;
      }
    }
  }
}

export interface CommandErrorCodes {
  REVISION_CONFLICT: "REVISION_CONFLICT";
  VALIDATION: "VALIDATION";
  NODE_NOT_FOUND: "NODE_NOT_FOUND";
  TOKEN_NOT_FOUND: "TOKEN_NOT_FOUND";
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH";
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO";
  NOTHING_TO_REDO: "NOTHING_TO_REDO";
  FORBIDDEN: "FORBIDDEN";
  LOCKED: "LOCKED";
}

export const ERROR_CODES: CommandErrorCodes = {
  REVISION_CONFLICT: "REVISION_CONFLICT",
  VALIDATION: "VALIDATION",
  NODE_NOT_FOUND: "NODE_NOT_FOUND",
  TOKEN_NOT_FOUND: "TOKEN_NOT_FOUND",
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH",
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO",
  NOTHING_TO_REDO: "NOTHING_TO_REDO",
  FORBIDDEN: "FORBIDDEN",
  LOCKED: "LOCKED",
};

/** Build an atomic SetLayout batch for a node at the document's current revision. */
export function setLayoutBatch(
  document: Document,
  id: Id,
  layout: Layout,
  idempotencyKey?: IdempotencyKey
): Batch {
  return {
    expected_revision: document.manifest.revision,
    ...(idempotencyKey !== undefined ? { idempotency_key: idempotencyKey } : {}),
    operations: [{ kind: "SetLayout", id: deepClone(id), layout: deepClone(layout) }],
  };
}

/** Build an atomic UpdateNode batch for sizing/min/max/layout changes. */
export function updateNodeSizingBatch(
  document: Document,
  id: Id,
  patch: Pick<NodePatch, "size_mode" | "min" | "max" | "layout">,
  idempotencyKey?: IdempotencyKey
): Batch {
  return {
    expected_revision: document.manifest.revision,
    ...(idempotencyKey !== undefined ? { idempotency_key: idempotencyKey } : {}),
    operations: [{ kind: "UpdateNode", id: deepClone(id), patch: deepClone(patch) }],
  };
}
