// Atomic document commands and revision history — M1-03.
// All mutations go through `applyBatch` → `ApplyResult` (or `previewBatch` → `PreviewResult`),
// with strict graph validation, stale-revision conflict detection, idempotency replay and
// payload-mismatch checks, actor/permission hooks, locked-node protection, and undo/redo as
// new monotonic revisions. Framework-independent: no DOM, React, SDK, or network imports.
import type {
  BaselineGrid,
  Component,
  Document,
  FrameLayoutGrid,
  Node,
  Layout,
  Paint,
  SizeMode,
  Geometry,
  Id,
  TextBody,
  Token,
} from "./index";
import { canonicalJson, isValidId, validateStrict } from "./index";
import {
  affectedInstanceIds,
  buildDetachedSubtree,
  componentUsage,
  planInstanceSwap,
  validateOverrideEntry,
  validateSlotInsertion,
  validateVariantSelection,
  type ComponentSlot,
  type ComponentVariant,
  type VariantAxis,
} from "./components";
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
export const DEFAULT_MAX_HISTORY_ENTRIES = 50;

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
  variant?: Record<string, string> | null;
  layout_grids?: FrameLayoutGrid[] | null;
  baseline_grid?: BaselineGrid | null;
}

export interface ComponentNodePatch {
  id: Id;
  patch: NodePatch;
}

export interface ComponentPatch {
  name?: string;
  group?: string | null;
  overrides_whitelist?: string[];
  variant_axes?: VariantAxis[] | null;
  variants?: ComponentVariant[] | null;
  /** Replace or clear named content slots. A slot cycle is rejected by document validation. */
  slots?: ComponentSlot[] | null;
  node_patches?: ComponentNodePatch[];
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

export interface OperationCreateComponent {
  kind: "CreateComponent";
  component: Component;
}

export interface OperationUpdateComponent {
  kind: "UpdateComponent";
  id: Id;
  patch: ComponentPatch;
}

export interface OperationDeleteComponent {
  kind: "DeleteComponent";
  id: Id;
  detach_instances?: boolean;
}

export interface OperationCreateInstance {
  kind: "CreateInstance";
  id: Id;
  component_id: Id;
  parent_id?: Id | null;
  page_id?: Id | null;
  name?: string;
  geometry?: Geometry;
  variant?: Record<string, string>;
  overrides?: Record<string, unknown>;
}

export interface OperationSetOverride {
  kind: "SetOverride";
  instance_id: Id;
  key: string;
  value: unknown;
}

export interface OperationResetOverride {
  kind: "ResetOverride";
  instance_id: Id;
  key?: string | null;
}

export interface OperationSetInstanceVariant {
  kind: "SetInstanceVariant";
  instance_id: Id;
  variant: Record<string, string>;
}

export interface OperationDetachInstance {
  kind: "DetachInstance";
  instance_id: Id;
}

export interface OperationSwapInstance {
  kind: "SwapInstance";
  instance_id: Id;
  target_component_id: Id;
  /** Required when the swap drops incompatible variant values or overrides (DS08). */
  confirm?: boolean;
}

export interface OperationCreatePage {
  kind: "CreatePage";
  id: Id;
  name: string;
}

export interface OperationRenamePage {
  kind: "RenamePage";
  id: Id;
  name: string;
}

export interface OperationReorderPage {
  kind: "ReorderPage";
  id: Id;
  index: number;
}

export interface OperationDeletePage {
  kind: "DeletePage";
  id: Id;
  replacement_page?: { id: Id; name: string };
}

export interface OperationCreateSection {
  kind: "CreateSection";
  page_id: Id;
  id: Id;
  name: string;
  frame_ids?: Id[];
}

export interface OperationRenameSection {
  kind: "RenameSection";
  page_id: Id;
  id: Id;
  name: string;
}

export interface OperationDeleteSection {
  kind: "DeleteSection";
  page_id: Id;
  id: Id;
}

export interface OperationSetSectionFrames {
  kind: "SetSectionFrames";
  page_id: Id;
  id: Id;
  frame_ids: Id[];
}

export interface OperationCreateNode {
  kind: "CreateNode";
  node: Node;
  page_id?: Id | null;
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
  | OperationCreatePage
  | OperationRenamePage
  | OperationReorderPage
  | OperationDeletePage
  | OperationCreateSection
  | OperationRenameSection
  | OperationDeleteSection
  | OperationSetSectionFrames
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
  | OperationBindToken
  | OperationCreateComponent
  | OperationUpdateComponent
  | OperationDeleteComponent
  | OperationCreateInstance
  | OperationSetOverride
  | OperationResetOverride
  | OperationSetInstanceVariant
  | OperationDetachInstance
  | OperationSwapInstance;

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
  affected_instance_ids?: Id[];
  dependency_counts?: Record<string, number>;
  affected_page_ids?: Id[];
  affected_frame_ids?: Id[];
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
    | "COMPONENT_NOT_FOUND"
    | "MISSING_SOURCE"
    | "INVALID_VARIANT"
    | "INVALID_OVERRIDE"
    | "INVALID_SWAP"
    | "SLOT_VIOLATION"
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

export interface DocumentHistoryEntry {
  document: Document;
  target_revision: Revision;
  changed_ids: Id[];
  idempotency_key?: string;
}

export interface DocumentHistorySnapshot {
  past: DocumentHistoryEntry[];
  future: DocumentHistoryEntry[];
}

function isHistoryEntry(raw: unknown): raw is DocumentHistoryEntry {
  if (!raw || typeof raw !== "object") return false;
  const entry = raw as Partial<DocumentHistoryEntry>;
  if (!Number.isSafeInteger(entry.target_revision) || (entry.target_revision ?? 0) < 1) return false;
  if (!Array.isArray(entry.changed_ids)) return false;
  if (!entry.changed_ids.every((id) => typeof id?.value === "string" && id.value.length > 0)) return false;
  if (entry.idempotency_key !== undefined && typeof entry.idempotency_key !== "string") return false;
  if (!entry.document || typeof entry.document !== "object") return false;
  return entry.document.manifest?.revision === entry.target_revision;
}

function cloneHistoryEntries(raw: unknown, maxEntries: number): DocumentHistoryEntry[] {
  if (!Array.isArray(raw) || maxEntries <= 0) return [];
  const valid = raw.filter(isHistoryEntry).map((entry) => deepClone(entry));
  return valid.slice(-maxEntries);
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
    patch.token_bindings === undefined &&
    patch.variant === undefined &&
    patch.layout_grids === undefined &&
    patch.baseline_grid === undefined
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

const MAX_PAGE_NAME_LENGTH = 80;

function validatePageName(name: unknown): string | null {
  if (typeof name !== "string") return "Page name must be a string";
  const trimmed = name.trim();
  if (trimmed.length === 0) return "Page name cannot be empty";
  if (trimmed.length > MAX_PAGE_NAME_LENGTH) {
    return `Page name cannot exceed ${MAX_PAGE_NAME_LENGTH} characters`;
  }
  return null;
}

function idExistsInDocument(doc: Document, id: Id): boolean {
  if (doc.manifest.document_id.value === id.value || doc.manifest.project_id.value === id.value) {
    return true;
  }
  if (
    doc.manifest.pages.some(
      (p) =>
        p.id.value === id.value ||
        p.nodes.some((n) => n.id.value === id.value) ||
        (p.sections?.some((s) => s.id.value === id.value) ?? false)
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

  const prevPages = new Map(prev.manifest.pages.map((page, index) => [page.id.value, { page, index }]));
  const nextPages = new Map(next.manifest.pages.map((page, index) => [page.id.value, { page, index }]));
  for (const [idStr, nextEntry] of nextPages.entries()) {
    const prevEntry = prevPages.get(idStr);
    if (!prevEntry) {
      added_ids.push(nextEntry.page.id);
    } else if (
      prevEntry.page.name !== nextEntry.page.name ||
      prevEntry.index !== nextEntry.index ||
      canonicalJson(prevEntry.page.sections ?? []) !== canonicalJson(nextEntry.page.sections ?? [])
    ) {
      modified_ids.push(nextEntry.page.id);
    }
  }
  for (const [idStr, prevEntry] of prevPages.entries()) {
    if (!nextPages.has(idStr)) {
      removed_ids.push(prevEntry.page.id);
    }
  }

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
  const prevComps = new Map(prev.components.map((c) => [c.id.value, c]));
  const nextComps = new Map(next.components.map((c) => [c.id.value, c]));
  for (const [idStr, nextComp] of nextComps.entries()) {
    const prevComp = prevComps.get(idStr);
    if (!prevComp) {
      added_ids.push(nextComp.id);
    } else if (canonicalJson(prevComp) !== canonicalJson(nextComp)) {
      modified_ids.push(nextComp.id);
    }
  }
  for (const [idStr, prevComp] of prevComps.entries()) {
    if (!nextComps.has(idStr)) {
      removed_ids.push(prevComp.id);
    }
  }

  const affected_instance_ids = affectedInstanceIds(prev, next);
  const dependency_counts: Record<string, number> = {};
  if (affected_instance_ids.length > 0 || canonicalJson(prev.components) !== canonicalJson(next.components)) {
    for (const comp of next.components) {
      const usage = componentUsage(next, comp.id);
      if (usage.instance_ids.length > 0) {
        dependency_counts[comp.id.value] = usage.instance_ids.length;
      }
    }
  }

  return {
    added_ids,
    removed_ids,
    modified_ids,
    ...(affected_instance_ids.length > 0 ? { affected_instance_ids } : {}),
    ...(Object.keys(dependency_counts).length > 0 ? { dependency_counts } : {}),
  };
}

function collectTargetIds(operations: Operation[]): Id[] {
  return operations.map((op) => {
    switch (op.kind) {
      case "CreatePage":
      case "RenamePage":
      case "ReorderPage":
      case "DeletePage":
      case "CreateSection":
      case "RenameSection":
      case "DeleteSection":
      case "SetSectionFrames":
        return op.id;
      case "CreateNode":
        return op.node.id;
      case "CreateToken":
        return op.token.id;
      case "BindToken":
        return op.node_id;
      case "SetArtworkTheme":
        return { value: "artwork-theme" };
      case "CreateComponent":
        return op.component.id;
      case "CreateInstance":
        return op.id;
      case "SetOverride":
      case "ResetOverride":
      case "SetInstanceVariant":
      case "DetachInstance":
      case "SwapInstance":
        return op.instance_id;
      default:
        return op.id;
    }
  });
}

export interface DocumentStoreOptions {
  document: Document;
  history?: DocumentHistorySnapshot;
  maxHistoryEntries?: number;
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
  private past: DocumentHistoryEntry[];
  private future: DocumentHistoryEntry[];
  private readonly maxHistoryEntries: number;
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
    const maxHistory = options.maxHistoryEntries ?? DEFAULT_MAX_HISTORY_ENTRIES;
    if (!Number.isInteger(maxHistory) || maxHistory < 0) {
      throw commandError(
        "VALIDATION",
        `maxHistoryEntries must be a non-negative integer, got ${String(options.maxHistoryEntries)}`
      );
    }
    this.currentDoc = initial;
    this.revision = initial.manifest.revision;
    this.maxHistoryEntries = maxHistory;
    this.past = cloneHistoryEntries(options.history?.past, maxHistory);
    this.future = cloneHistoryEntries(options.history?.future, maxHistory);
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

  /// Export the bounded undo/redo cursor for persistence, with no shared references.
  exportHistory(): DocumentHistorySnapshot {
    return deepClone({ past: this.past, future: this.future });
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
    this.trimPast();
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
    this.trimFuture();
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
    this.trimPast();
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
    this.trimPast();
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

  private trimPast(): void {
    this.past = this.maxHistoryEntries === 0 ? [] : this.past.slice(-this.maxHistoryEntries);
  }

  private trimFuture(): void {
    this.future = this.maxHistoryEntries === 0 ? [] : this.future.slice(-this.maxHistoryEntries);
  }

  private findHistorySnapshot(target: Revision): DocumentHistoryEntry | null {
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
      case "CreatePage": {
        const nameError = validatePageName(op.name);
        if (nameError) {
          return commandError("VALIDATION", nameError, { id: op.id.value });
        }
        if (idExistsInDocument(doc, op.id) || batchDeleted.has(op.id.value)) {
          return commandError("VALIDATION", `Duplicate or deleted page id ${op.id.value}`, {
            id: op.id.value,
          });
        }
        doc.manifest.pages.push({
          id: deepClone(op.id),
          name: op.name.trim(),
          nodes: [],
          ordered_root_ids: [],
        });
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "RenamePage": {
        const nameError = validatePageName(op.name);
        if (nameError) {
          return commandError("VALIDATION", nameError, { id: op.id.value });
        }
        const page = doc.manifest.pages.find((item) => item.id.value === op.id.value);
        if (!page) {
          return commandError("NODE_NOT_FOUND", `Page ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        page.name = op.name.trim();
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "ReorderPage": {
        const fromIndex = doc.manifest.pages.findIndex((item) => item.id.value === op.id.value);
        if (fromIndex < 0) {
          return commandError("NODE_NOT_FOUND", `Page ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        if (
          !Number.isInteger(op.index) ||
          op.index < 0 ||
          op.index >= doc.manifest.pages.length
        ) {
          return commandError("VALIDATION", `Invalid page index ${op.index}`, {
            id: op.id.value,
            index: op.index,
          });
        }
        if (fromIndex !== op.index) {
          const [moved] = doc.manifest.pages.splice(fromIndex, 1);
          doc.manifest.pages.splice(op.index, 0, moved!);
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "DeletePage": {
        const pageIdx = doc.manifest.pages.findIndex((item) => item.id.value === op.id.value);
        if (pageIdx < 0) {
          return commandError("NODE_NOT_FOUND", `Page ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        const target = doc.manifest.pages[pageIdx]!;
        if (doc.manifest.pages.length <= 1) {
          if (!op.replacement_page) {
            return commandError(
              "VALIDATION",
              "Cannot delete the last page without a safe empty replacement page",
              { id: op.id.value }
            );
          }
          const replNameErr = validatePageName(op.replacement_page.name);
          if (replNameErr) {
            return commandError("VALIDATION", replNameErr, { id: op.replacement_page.id.value });
          }
          if (!isValidId(op.replacement_page.id.value)) {
            return commandError("VALIDATION", `Invalid replacement page id ${op.replacement_page.id.value}`, {
              id: op.replacement_page.id.value,
            });
          }
          if (
            idExistsInDocument(doc, op.replacement_page.id) ||
            batchDeleted.has(op.replacement_page.id.value)
          ) {
            return commandError(
              "VALIDATION",
              `Duplicate or deleted replacement page id ${op.replacement_page.id.value}`,
              { id: op.replacement_page.id.value }
            );
          }
          for (const node of target.nodes) {
            batchDeleted.add(node.id.value);
            changedIds.push(deepClone(node.id));
          }
          for (const section of target.sections ?? []) {
            batchDeleted.add(section.id.value);
            changedIds.push(deepClone(section.id));
          }
          batchDeleted.add(target.id.value);
          changedIds.push(deepClone(target.id));
          doc.manifest.pages[0] = {
            id: deepClone(op.replacement_page.id),
            name: op.replacement_page.name.trim(),
            nodes: [],
            ordered_root_ids: [],
          };
          changedIds.push(deepClone(op.replacement_page.id));
          return null;
        }
        for (const node of target.nodes) {
          batchDeleted.add(node.id.value);
          changedIds.push(deepClone(node.id));
        }
        for (const section of target.sections ?? []) {
          batchDeleted.add(section.id.value);
          changedIds.push(deepClone(section.id));
        }
        batchDeleted.add(target.id.value);
        doc.manifest.pages.splice(pageIdx, 1);
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "CreateSection": {
        const page = doc.manifest.pages.find((item) => item.id.value === op.page_id.value);
        if (!page) {
          return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, {
            id: op.page_id.value,
          });
        }
        const nameError = validatePageName(op.name);
        if (nameError) {
          return commandError("VALIDATION", nameError.replace("Page", "Section"), { id: op.id.value });
        }
        if (!isValidId(op.id.value)) {
          return commandError("VALIDATION", `Invalid section id ${op.id.value}`, { id: op.id.value });
        }
        if (idExistsInDocument(doc, op.id) || batchDeleted.has(op.id.value)) {
          return commandError("VALIDATION", `Duplicate or deleted section id ${op.id.value}`, {
            id: op.id.value,
          });
        }
        const frameIds = op.frame_ids ?? [];
        const seenFrameIds = new Set<string>();
        for (const frameId of frameIds) {
          if (seenFrameIds.has(frameId.value)) {
            return commandError("VALIDATION", `Duplicate frame id ${frameId.value} in section`, {
              id: frameId.value,
            });
          }
          seenFrameIds.add(frameId.value);
          const node = page.nodes.find((n) => n.id.value === frameId.value);
          if (!node) {
            return commandError("NODE_NOT_FOUND", `Frame ${frameId.value} not found on page`, {
              id: frameId.value,
            });
          }
          if (node.kind !== "frame") {
            return commandError("VALIDATION", `Section can only group frame nodes, got ${node.kind}`, {
              id: frameId.value,
            });
          }
        }
        if (seenFrameIds.size > 0 && page.sections) {
          for (const existing of page.sections) {
            existing.frame_ids = existing.frame_ids.filter((id) => !seenFrameIds.has(id.value));
          }
        }
        if (!page.sections) page.sections = [];
        page.sections.push({
          id: deepClone(op.id),
          name: op.name.trim(),
          frame_ids: deepClone(frameIds),
        });
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "RenameSection": {
        const page = doc.manifest.pages.find((item) => item.id.value === op.page_id.value);
        if (!page) {
          return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, {
            id: op.page_id.value,
          });
        }
        const nameError = validatePageName(op.name);
        if (nameError) {
          return commandError("VALIDATION", nameError.replace("Page", "Section"), { id: op.id.value });
        }
        const section = page.sections?.find((item) => item.id.value === op.id.value);
        if (!section) {
          return commandError("NODE_NOT_FOUND", `Section ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        section.name = op.name.trim();
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "DeleteSection": {
        const page = doc.manifest.pages.find((item) => item.id.value === op.page_id.value);
        if (!page) {
          return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, {
            id: op.page_id.value,
          });
        }
        const idx = page.sections?.findIndex((item) => item.id.value === op.id.value) ?? -1;
        if (idx < 0) {
          return commandError("NODE_NOT_FOUND", `Section ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        page.sections!.splice(idx, 1);
        if (page.sections!.length === 0) {
          delete page.sections;
        }
        batchDeleted.add(op.id.value);
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "SetSectionFrames": {
        const page = doc.manifest.pages.find((item) => item.id.value === op.page_id.value);
        if (!page) {
          return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, {
            id: op.page_id.value,
          });
        }
        const section = page.sections?.find((item) => item.id.value === op.id.value);
        if (!section) {
          return commandError("NODE_NOT_FOUND", `Section ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        const seenFrameIds = new Set<string>();
        for (const frameId of op.frame_ids) {
          if (seenFrameIds.has(frameId.value)) {
            return commandError("VALIDATION", `Duplicate frame id ${frameId.value} in section`, {
              id: frameId.value,
            });
          }
          seenFrameIds.add(frameId.value);
          const node = page.nodes.find((n) => n.id.value === frameId.value);
          if (!node) {
            return commandError("NODE_NOT_FOUND", `Frame ${frameId.value} not found on page`, {
              id: frameId.value,
            });
          }
          if (node.kind !== "frame") {
            return commandError("VALIDATION", `Section can only group frame nodes, got ${node.kind}`, {
              id: frameId.value,
            });
          }
        }
        for (const other of page.sections ?? []) {
          if (other.id.value !== section.id.value) {
            other.frame_ids = other.frame_ids.filter((id) => !seenFrameIds.has(id.value));
          }
        }
        section.frame_ids = deepClone(op.frame_ids);
        changedIds.push(deepClone(op.id));
        return null;
      }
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
          if (parent && parent.kind === "instance") {
            const containerNodes = getContainerNodes(doc, loc);
            const existing = containerNodes.filter(
              (n) => parent.children.some((c) => c.value === n.id.value)
            );
            const slotCheck = validateSlotInsertion(doc, parent, existing, [newNode]);
            if (!slotCheck.ok) {
              return commandError("SLOT_VIOLATION", slotCheck.error, {
                instanceId: parent.id.value,
                nodeId: newNode.id.value,
              });
            }
          }
          if (parent && !parent.children.some((c) => c.value === newNode.id.value)) {
            parent.children.push(deepClone(newNode.id));
          }
        } else {
          if (doc.manifest.pages.length === 0) {
            return commandError("VALIDATION", "Document has no pages");
          }
          const pageIdx = op.page_id
            ? doc.manifest.pages.findIndex((p) => p.id.value === op.page_id!.value)
            : 0;
          if (pageIdx < 0) {
            return commandError("NODE_NOT_FOUND", `Page ${op.page_id!.value} not found`, {
              id: op.page_id!.value,
            });
          }
          const page = doc.manifest.pages[pageIdx]!;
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
        applyNodePatchFields(node, op.patch);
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

          const dstParentNode = findNodeInContainer(doc, dstLoc, op.parent_id);
          if (dstParentNode && dstParentNode.kind === "instance") {
            const ancestorChain = collectAncestorChain(doc, op.parent_id);
            const movedIndex = ancestorChain.findIndex((aid) => aid.value === op.id.value);
            if (movedIndex >= 0) {
              const chain = [op.id.value, ...ancestorChain.slice(0, movedIndex).map((aid) => aid.value)];
              return commandError(
                "SLOT_VIOLATION",
                `Cannot insert own ancestor ${op.id.value} into slot of instance ${op.parent_id.value}; chain: ${chain.join(" -> ")}`,
                { id: op.id.value, instanceId: op.parent_id.value, chain }
              );
            }
            const containerNodes = getContainerNodes(doc, dstLoc);
            const existing = containerNodes.filter(
              (n) =>
                n.id.value !== op.id.value &&
                dstParentNode.children.some((c) => c.value === n.id.value)
            );
            const movedNode = findNodeInContainer(doc, srcLoc, op.id);
            if (movedNode) {
              const slotCheck = validateSlotInsertion(doc, dstParentNode, existing, [movedNode]);
              if (!slotCheck.ok) {
                return commandError("SLOT_VIOLATION", slotCheck.error, {
                  instanceId: dstParentNode.id.value,
                  nodeId: op.id.value,
                });
              }
            }
          }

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
            if (srcPage.sections) {
              for (const sec of srcPage.sections) {
                sec.frame_ids = sec.frame_ids.filter((id) => !subtreeSet.has(id.value));
              }
            }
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
          const targetPage = doc.manifest.pages[loc.index]!;
          targetPage.nodes = targetPage.nodes.filter(
            (n) => !subtreeSet.has(n.id.value)
          );
          if (targetPage.sections) {
            for (const sec of targetPage.sections) {
              sec.frame_ids = sec.frame_ids.filter((id) => !subtreeSet.has(id.value));
            }
          }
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
          if (node.kind === "instance" && op.token_id !== null) {
            if (!node.component_ref) {
              return commandError(
                "MISSING_SOURCE",
                `Instance ${op.node_id.value} has no component_ref source`,
                { id: op.node_id.value }
              );
            }
            const comp = doc.components.find((c) => c.id.value === node.component_ref!.value);
            if (!comp) {
              return commandError(
                "MISSING_SOURCE",
                `Component ${node.component_ref.value} not found`,
                { id: node.component_ref.value }
              );
            }
            const check = validateOverrideEntry(
              comp,
              key,
              { token_id: op.token_id.value },
              doc.tokens
            );
            if (!check.ok) {
              return commandError("INVALID_OVERRIDE", check.error, {
                instanceId: op.node_id.value,
                key,
              });
            }
          }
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
      case "CreateComponent": {
        if (idExistsInDocument(doc, op.component.id) || batchDeleted.has(op.component.id.value)) {
          return commandError("VALIDATION", `Duplicate component id ${op.component.id.value}`, {
            id: op.component.id.value,
          });
        }
        for (const n of op.component.nodes) {
          if (idExistsInDocument(doc, n.id) || batchDeleted.has(n.id.value)) {
            return commandError("VALIDATION", `Duplicate node id ${n.id.value}`, {
              id: n.id.value,
            });
          }
        }
        doc.components.push(deepClone(op.component));
        changedIds.push(deepClone(op.component.id));
        return null;
      }
      case "UpdateComponent": {
        const comp = doc.components.find((c) => c.id.value === op.id.value);
        if (!comp) {
          return commandError("COMPONENT_NOT_FOUND", `Component ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        const patch = deepClone(op.patch);
        if (patch.name !== undefined) comp.name = patch.name;
        if (patch.group !== undefined) {
          if (patch.group === null) {
            delete comp.group;
          } else {
            comp.group = patch.group;
          }
        }
        if (patch.overrides_whitelist !== undefined) {
          comp.overrides_whitelist = patch.overrides_whitelist;
        }
        if (patch.variant_axes !== undefined) {
          if (patch.variant_axes === null) {
            delete comp.variant_axes;
          } else {
            comp.variant_axes = patch.variant_axes;
          }
        }
        if (patch.variants !== undefined) {
          if (patch.variants === null) {
            delete comp.variants;
          } else {
            comp.variants = patch.variants;
          }
        }
        if (patch.slots !== undefined) {
          if (patch.slots === null) {
            delete comp.slots;
          } else {
            comp.slots = patch.slots;
          }
        }
        if (patch.node_patches !== undefined) {
          for (const np of patch.node_patches) {
            const targetNode = comp.nodes.find((n) => n.id.value === np.id.value);
            if (!targetNode) {
              return commandError("NODE_NOT_FOUND", `Component node ${np.id.value} not found`, {
                id: np.id.value,
              });
            }
            applyNodePatchFields(targetNode, np.patch);
            changedIds.push(deepClone(np.id));
          }
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "DeleteComponent": {
        const compIdx = doc.components.findIndex((c) => c.id.value === op.id.value);
        if (compIdx < 0) {
          return commandError("COMPONENT_NOT_FOUND", `Component ${op.id.value} not found`, {
            id: op.id.value,
          });
        }
        if (op.detach_instances) {
          const instanceIds: Id[] = [];
          for (const page of doc.manifest.pages) {
            for (const n of page.nodes) {
              if (n.kind === "instance" && n.component_ref?.value === op.id.value) {
                instanceIds.push(deepClone(n.id));
              }
            }
          }
          for (const instId of instanceIds) {
            const detErr = detachInstanceInDoc(doc, instId, changedIds, batchDeleted);
            if (detErr) return detErr;
          }
        }
        const [removed] = doc.components.splice(compIdx, 1);
        for (const n of removed!.nodes) {
          batchDeleted.add(n.id.value);
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "CreateInstance": {
        if (idExistsInDocument(doc, op.id) || batchDeleted.has(op.id.value)) {
          return commandError("VALIDATION", `Duplicate or deleted node id ${op.id.value}`, {
            id: op.id.value,
          });
        }
        const component = doc.components.find((c) => c.id.value === op.component_id.value);
        if (!component) {
          return commandError(
            "COMPONENT_NOT_FOUND",
            `Component ${op.component_id.value} not found`,
            { id: op.component_id.value }
          );
        }
        const rootTpl = component.nodes.find((n) => n.id.value === component.root_node_id.value);
        if (!rootTpl) {
          return commandError(
            "VALIDATION",
            `Component ${component.id.value} missing root template node ${component.root_node_id.value}`
          );
        }
        const variantRes = validateVariantSelection(component, op.variant ?? {});
        if (!variantRes.ok) {
          return commandError("INVALID_VARIANT", variantRes.error, {
            componentId: component.id.value,
            instanceId: op.id.value,
          });
        }
        const effectiveOverrides = deepClone(op.overrides ?? {});
        for (const [k, v] of Object.entries(effectiveOverrides)) {
          const ovCheck = validateOverrideEntry(component, k, v, doc.tokens, doc.components);
          if (!ovCheck.ok) {
            return commandError("INVALID_OVERRIDE", ovCheck.error, {
              componentId: component.id.value,
              instanceId: op.id.value,
              key: k,
            });
          }
        }
        const instNode: Node = {
          id: deepClone(op.id),
          kind: "instance",
          name: op.name ?? `${component.name} Instance`,
          parent_id: op.parent_id ? deepClone(op.parent_id) : null,
          children: [],
          visible: true,
          locked: false,
          geometry: deepClone(op.geometry ?? rootTpl.geometry),
          layout: { kind: "none" },
          size_mode: [...rootTpl.size_mode] as [SizeMode, SizeMode],
          min: [...rootTpl.min] as [number, number],
          max: [...rootTpl.max] as [number, number],
          paint: { kind: "none" },
          asset_ref: null,
          component_ref: deepClone(op.component_id),
          overrides: effectiveOverrides,
          semantic_role: rootTpl.semantic_role,
          ...(Object.keys(variantRes.value).length > 0 ? { variant: variantRes.value } : {}),
        };
        if (op.parent_id !== undefined && op.parent_id !== null) {
          const loc = findNodeContainer(doc, op.parent_id);
          if (!loc) {
            return commandError(
              "NODE_NOT_FOUND",
              `Parent node ${op.parent_id.value} not found`,
              { id: op.parent_id.value }
            );
          }
          const lockErr = ensureUnlocked(doc, loc, op.parent_id);
          if (lockErr) return lockErr;
          getContainerNodes(doc, loc).push(instNode);
          const parent = findNodeInContainer(doc, loc, op.parent_id);
          if (parent && parent.kind === "instance") {
            const containerNodes = getContainerNodes(doc, loc);
            const existing = containerNodes.filter(
              (n) => parent.children.some((c) => c.value === n.id.value)
            );
            const slotCheck = validateSlotInsertion(doc, parent, existing, [instNode]);
            if (!slotCheck.ok) {
              return commandError("SLOT_VIOLATION", slotCheck.error, {
                instanceId: parent.id.value,
                nodeId: op.id.value,
              });
            }
          }
          if (parent && !parent.children.some((c) => c.value === op.id.value)) {
            parent.children.push(deepClone(op.id));
          }
        } else {
          if (doc.manifest.pages.length === 0) {
            return commandError("VALIDATION", "Document has no pages");
          }
          const pageIdx = op.page_id
            ? doc.manifest.pages.findIndex((p) => p.id.value === op.page_id!.value)
            : 0;
          if (pageIdx < 0) {
            return commandError("NODE_NOT_FOUND", `Page ${op.page_id!.value} not found`, {
              id: op.page_id!.value,
            });
          }
          const page = doc.manifest.pages[pageIdx]!;
          page.nodes.push(instNode);
          if (!page.ordered_root_ids.some((r) => r.value === op.id.value)) {
            page.ordered_root_ids.push(deepClone(op.id));
          }
        }
        changedIds.push(deepClone(op.id));
        return null;
      }
      case "SetOverride": {
        const loc = findNodeContainer(doc, op.instance_id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, {
            id: op.instance_id.value,
          });
        }
        const lockErr = ensureUnlocked(doc, loc, op.instance_id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.instance_id)!;
        if (node.kind !== "instance") {
          return commandError(
            "INVALID_OVERRIDE",
            `Node ${op.instance_id.value} is not a component instance`
          );
        }
        if (!node.component_ref) {
          return commandError(
            "MISSING_SOURCE",
            `Instance ${op.instance_id.value} has no component_ref source`,
            { id: op.instance_id.value }
          );
        }
        const comp = doc.components.find((c) => c.id.value === node.component_ref!.value);
        if (!comp) {
          return commandError(
            "MISSING_SOURCE",
            `Component ${node.component_ref.value} not found`,
            { id: node.component_ref.value }
          );
        }
        const check = validateOverrideEntry(comp, op.key, op.value, doc.tokens, doc.components);
        if (!check.ok) {
          return commandError("INVALID_OVERRIDE", check.error, {
            instanceId: op.instance_id.value,
            key: op.key,
          });
        }
        node.overrides[op.key] = deepClone(op.value);
        changedIds.push(deepClone(op.instance_id));
        return null;
      }
      case "ResetOverride": {
        const loc = findNodeContainer(doc, op.instance_id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, {
            id: op.instance_id.value,
          });
        }
        const lockErr = ensureUnlocked(doc, loc, op.instance_id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.instance_id)!;
        if (node.kind !== "instance") {
          return commandError(
            "INVALID_OVERRIDE",
            `Node ${op.instance_id.value} is not a component instance`
          );
        }
        if (op.key !== undefined && op.key !== null) {
          delete node.overrides[op.key];
        } else {
          node.overrides = {};
        }
        changedIds.push(deepClone(op.instance_id));
        return null;
      }
      case "SetInstanceVariant": {
        const loc = findNodeContainer(doc, op.instance_id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, {
            id: op.instance_id.value,
          });
        }
        const lockErr = ensureUnlocked(doc, loc, op.instance_id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.instance_id)!;
        if (node.kind !== "instance") {
          return commandError(
            "INVALID_VARIANT",
            `Node ${op.instance_id.value} is not a component instance`
          );
        }
        if (!node.component_ref) {
          return commandError(
            "MISSING_SOURCE",
            `Instance ${op.instance_id.value} has no component_ref source`,
            { id: op.instance_id.value }
          );
        }
        const comp = doc.components.find((c) => c.id.value === node.component_ref!.value);
        if (!comp) {
          return commandError(
            "MISSING_SOURCE",
            `Component ${node.component_ref.value} not found`,
            { id: node.component_ref.value }
          );
        }
        const merged = { ...(node.variant ?? {}), ...op.variant };
        const validated = validateVariantSelection(comp, merged);
        if (!validated.ok) {
          return commandError("INVALID_VARIANT", validated.error, {
            instanceId: op.instance_id.value,
            componentId: comp.id.value,
          });
        }
        if (Object.keys(validated.value).length === 0) {
          delete node.variant;
        } else {
          node.variant = validated.value;
        }
        changedIds.push(deepClone(op.instance_id));
        return null;
      }
      case "DetachInstance": {
        return detachInstanceInDoc(doc, op.instance_id, changedIds, batchDeleted);
      }
      case "SwapInstance": {
        const loc = findNodeContainer(doc, op.instance_id);
        if (!loc) {
          return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, {
            id: op.instance_id.value,
          });
        }
        const lockErr = ensureUnlocked(doc, loc, op.instance_id);
        if (lockErr) return lockErr;
        const node = findNodeInContainer(doc, loc, op.instance_id)!;
        if (node.kind !== "instance") {
          return commandError(
            "VALIDATION",
            `Node ${op.instance_id.value} is not a component instance`,
            { id: op.instance_id.value }
          );
        }
        const target = doc.components.find((c) => c.id.value === op.target_component_id.value);
        if (!target) {
          return commandError(
            "COMPONENT_NOT_FOUND",
            `Component ${op.target_component_id.value} not found`,
            { id: op.target_component_id.value }
          );
        }
        if (node.children.length > 0 && (target.slots ?? []).length === 0) {
          return commandError(
            "SLOT_VIOLATION",
            `Cannot swap instance ${op.instance_id.value} with slot content to component ${target.id.value}, which declares no slots`,
            { instanceId: op.instance_id.value, componentId: target.id.value }
          );
        }
        const planned = planInstanceSwap(doc, node, op.target_component_id);
        if (!planned.ok) {
          return commandError("INVALID_SWAP", planned.error, {
            instanceId: op.instance_id.value,
            targetComponentId: op.target_component_id.value,
          });
        }
        const plan = planned.value;
        if (plan.requires_confirmation && op.confirm !== true) {
          return commandError(
            "INVALID_SWAP",
            `Swapping instance ${op.instance_id.value} to component ${target.id.value} drops incompatible state without confirmation: ${plan.mismatches
              .map((m) => `${m.field}: ${m.reason}`)
              .join("; ")}`,
            {
              instanceId: op.instance_id.value,
              targetComponentId: op.target_component_id.value,
              mismatches: plan.mismatches,
              dropped: plan.dropped,
              diff: plan.diff,
            }
          );
        }
        node.component_ref = { value: target.id.value };
        node.overrides = deepClone(plan.result_overrides);
        if (Object.keys(plan.result_variant).length > 0) {
          node.variant = deepClone(plan.result_variant);
        } else {
          delete node.variant;
        }
        changedIds.push(deepClone(op.instance_id));
        return null;
      }
    }
  }
}

function collectAncestorChain(doc: Document, startId: Id): Id[] {
  const chain: Id[] = [];
  const seen = new Set<string>();
  let current: Id | null = startId;
  while (current && !seen.has(current.value)) {
    seen.add(current.value);
    chain.push(deepClone(current));
    const loc = findNodeContainer(doc, current);
    if (!loc) break;
    const node = findNodeInContainer(doc, loc, current);
    current = node?.parent_id ?? null;
  }
  return chain;
}

function applyNodePatchFields(node: Node, patch: NodePatch): void {
  const cloned = deepClone(patch);
  if (cloned.name !== undefined) node.name = cloned.name;
  if (cloned.visible !== undefined) node.visible = cloned.visible;
  if (cloned.locked !== undefined) node.locked = cloned.locked;
  if (cloned.geometry !== undefined) node.geometry = cloned.geometry;
  if (cloned.layout !== undefined) node.layout = cloned.layout;
  if (cloned.size_mode !== undefined) node.size_mode = cloned.size_mode;
  if (cloned.min !== undefined) node.min = cloned.min;
  if (cloned.max !== undefined) node.max = cloned.max;
  if (cloned.paint !== undefined) node.paint = cloned.paint;
  if (cloned.asset_ref !== undefined) node.asset_ref = cloned.asset_ref;
  if (cloned.component_ref !== undefined) node.component_ref = cloned.component_ref;
  if (cloned.semantic_role !== undefined) node.semantic_role = cloned.semantic_role;
  if (cloned.text !== undefined) node.text = cloned.text;
  if (cloned.overrides !== undefined) node.overrides = cloned.overrides;
  if (cloned.token_bindings !== undefined) {
    if (cloned.token_bindings === null) {
      delete node.token_bindings;
    } else {
      node.token_bindings = cloned.token_bindings;
    }
  }
  if (cloned.variant !== undefined) {
    if (cloned.variant === null) {
      delete node.variant;
    } else {
      node.variant = cloned.variant;
    }
  }
  if (cloned.layout_grids !== undefined) {
    if (cloned.layout_grids === null || cloned.layout_grids.length === 0) {
      delete node.layout_grids;
    } else {
      node.layout_grids = cloned.layout_grids;
    }
  }
  if (cloned.baseline_grid !== undefined) {
    if (cloned.baseline_grid === null) {
      delete node.baseline_grid;
    } else {
      node.baseline_grid = cloned.baseline_grid;
    }
  }
}

function detachInstanceInDoc(
  doc: Document,
  instanceId: Id,
  changedIds: Id[],
  batchDeleted: Set<string>
): CommandError | null {
  const loc = findNodeContainer(doc, instanceId);
  if (!loc) {
    return commandError("NODE_NOT_FOUND", `Node ${instanceId.value} not found`, {
      id: instanceId.value,
    });
  }
  if (loc.kind !== "page") {
    return commandError(
      "VALIDATION",
      `Cannot detach instance ${instanceId.value} inside a component definition`,
      { id: instanceId.value }
    );
  }
  const lockErr = ensureUnlocked(doc, loc, instanceId);
  if (lockErr) return lockErr;
  const node = findNodeInContainer(doc, loc, instanceId)!;
  if (node.kind !== "instance") {
    return commandError("VALIDATION", `Node ${instanceId.value} is not an instance`, {
      id: instanceId.value,
    });
  }
  if (!node.component_ref) {
    return commandError(
      "MISSING_SOURCE",
      `Instance ${instanceId.value} has no component_ref source`,
      { id: instanceId.value }
    );
  }
  const usedIds = collectAllNodeIds(doc);
  for (const id of batchDeleted) usedIds.add(id);
  const detached = buildDetachedSubtree(doc, node, usedIds);
  if (!detached.ok) {
    return commandError("VALIDATION", detached.error, { id: instanceId.value });
  }
  const page = doc.manifest.pages[loc.index]!;
  const idx = page.nodes.findIndex((n) => n.id.value === instanceId.value);
  if (idx >= 0) {
    page.nodes[idx] = detached.root;
  }
  changedIds.push(deepClone(instanceId));
  for (const child of detached.children) {
    changedIds.push(deepClone(child.id));
    page.nodes.push(child);
  }
  return null;
}

export interface CommandErrorCodes {
  REVISION_CONFLICT: "REVISION_CONFLICT";
  VALIDATION: "VALIDATION";
  NODE_NOT_FOUND: "NODE_NOT_FOUND";
  TOKEN_NOT_FOUND: "TOKEN_NOT_FOUND";
  COMPONENT_NOT_FOUND: "COMPONENT_NOT_FOUND";
  MISSING_SOURCE: "MISSING_SOURCE";
  INVALID_VARIANT: "INVALID_VARIANT";
  INVALID_OVERRIDE: "INVALID_OVERRIDE";
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH";
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO";
  NOTHING_TO_REDO: "NOTHING_TO_REDO";
  FORBIDDEN: "FORBIDDEN";
  LOCKED: "LOCKED";
  SLOT_VIOLATION: "SLOT_VIOLATION";
  INVALID_SWAP: "INVALID_SWAP";
}

export const ERROR_CODES: CommandErrorCodes = {
  REVISION_CONFLICT: "REVISION_CONFLICT",
  VALIDATION: "VALIDATION",
  NODE_NOT_FOUND: "NODE_NOT_FOUND",
  TOKEN_NOT_FOUND: "TOKEN_NOT_FOUND",
  COMPONENT_NOT_FOUND: "COMPONENT_NOT_FOUND",
  MISSING_SOURCE: "MISSING_SOURCE",
  INVALID_VARIANT: "INVALID_VARIANT",
  INVALID_OVERRIDE: "INVALID_OVERRIDE",
  IDEMPOTENCY_MISMATCH: "IDEMPOTENCY_MISMATCH",
  NOTHING_TO_UNDO: "NOTHING_TO_UNDO",
  NOTHING_TO_REDO: "NOTHING_TO_REDO",
  FORBIDDEN: "FORBIDDEN",
  LOCKED: "LOCKED",
  SLOT_VIOLATION: "SLOT_VIOLATION",
  INVALID_SWAP: "INVALID_SWAP",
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
