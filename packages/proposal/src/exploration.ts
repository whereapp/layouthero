// Parallel exploration and semantic branches — C6-02 / M6-04.
// Immutable base revision, independent direction branches, comparison derived
// from actual document operations with alignment by stable node/token/
// requirement IDs, merge selection, conflict preview and approved merge.
import type {
  ApplyResult,
  BriefDocument,
  Document,
  DocumentStore,
  Operation,
  Revision,
} from "@layouthero/core";
import { canonicalJson, sha256Hex, validateStrict } from "@layouthero/core";
import type { TaskContext } from "@layouthero/task-composer";
import { ProposalEngine } from "./apply";
import { computeProposalDiff } from "./diff";
import type { Proposal, ProposalDiff } from "./types";

export type BranchStatus = "draft" | "approved" | "rejected" | "merged" | "archived";

export interface DirectionRequirementLink {
  /** Stable brief requirement ID (for example req-1). */
  requirementId: string;
  /** Stable node IDs in scope for this requirement. */
  nodeIds?: string[];
  /** Stable token IDs in scope for this requirement. */
  tokenIds?: string[];
}

export interface ExplorationDirectionInput {
  id: string;
  name: string;
  rationale: string;
  /** UX tradeoffs for this direction (view 39). */
  tradeoffs: string;
  requirements?: DirectionRequirementLink[];
  operations: Operation[];
}

export interface ExplorationBoardOptions {
  /** Optional structured brief; requirement links are checked against its stable IDs. */
  brief?: BriefDocument;
}

export interface ExplorationBranch {
  id: string;
  name: string;
  rationale: string;
  tradeoffs: string;
  base_revision: Revision;
  base_hash: string;
  status: BranchStatus;
  /** All operations since the immutable base, in branch order. */
  operations: Operation[];
  /** Derived document: base + operations. Never mutates the base document. */
  document: Document;
  diff: ProposalDiff;
  content_hash: string;
  requirement_links: DirectionRequirementLink[];
  edit_count: number;
  created_at: string;
  updated_at: string;
  merged_change_ids?: string[];
}

export interface ExplorationError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export type ExplorationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ExplorationError };

export type AlignmentKind = "node" | "token" | "component";

export interface ChangeStatusCell {
  status: "unchanged" | "added" | "removed" | "modified";
  changed: boolean;
  /** SHA-256 of the canonical value in this branch, or "absent". */
  value_hash: string;
}

export interface IdAlignment {
  id: string;
  kind: AlignmentKind;
  base_value_hash: string;
  branches: Record<string, ChangeStatusCell>;
  changed_by: string[];
  /** True when every branch that changes this ID derives the same value. */
  same_result: boolean;
}

export interface RequirementAlignment {
  requirementId: string;
  branches: Record<
    string,
    {
      linked: boolean;
      addressed: boolean;
      changedNodeIds: string[];
      changedTokenIds: string[];
    }
  >;
  addressed_by: string[];
  unequal_coverage: boolean;
}

export interface ComparisonException {
  code: string;
  message: string;
  branchId?: string;
  requirementId?: string;
}

export interface PairwiseComparison {
  a: string;
  b: string;
  common_changed_ids: string[];
  divergent_ids: string[];
  shared_same_ids: string[];
}

export interface BranchSummary {
  id: string;
  name: string;
  status: BranchStatus;
  base_revision: Revision;
  base_hash: string;
  content_hash: string;
  operations: number;
  added_ids: string[];
  removed_ids: string[];
  modified_ids: string[];
  node_change_ids: string[];
  token_change_ids: string[];
  component_change_ids: string[];
}

export interface ExplorationComparison {
  schema: "layouthero-c6-02-comparison-v1";
  base_revision: Revision;
  base_hash: string;
  branches: BranchSummary[];
  nodes: IdAlignment[];
  tokens: IdAlignment[];
  requirements: RequirementAlignment[];
  pairwise: PairwiseComparison[];
  exceptions: ComparisonException[];
  summary: {
    branch_count: number;
    distinct_content_hashes: number;
    materially_distinct: boolean;
    all_share_base: boolean;
    divergent_id_count: number;
  };
}

export interface MergeSelectionPart {
  branch_id: string;
  /** Stable added/modified/removed IDs to merge. Omit to select all branch changes. */
  change_ids?: string[];
}

export interface MergeConflict {
  kind: "node" | "token" | "component" | "document" | "operation" | "dependency";
  id: string;
  branches: string[];
  message: string;
  /** Canonical value per contributing branch (null = absent). */
  values: Record<string, unknown>;
  value_hashes: Record<string, string>;
}

export interface MergeOverlap {
  kind: AlignmentKind | "document";
  id: string;
  branches: string[];
}

export interface MergePreview {
  selections: MergeSelectionPart[];
  selected_change_ids: Record<string, string[]>;
  operations: Operation[];
  /** Derived merged document; null when conflicts exist. */
  merged_document: Document | null;
  diff: ProposalDiff | null;
  document_hash: string | null;
  conflicts: MergeConflict[];
  identical_overlaps: MergeOverlap[];
  clean: boolean;
}

export interface MergeResult {
  proposal: Proposal;
  merge: ApplyResult;
  merged_change_ids: Record<string, string[]>;
  preview: MergePreview;
}

export interface BaseSnapshot {
  revision: Revision;
  hash: string;
}

const ABSENT_HASH = "absent";

type NodeLike = NonNullable<Document["manifest"]["pages"][number]["nodes"][number]>;
type TokenLike = Document["tokens"][number];
type ComponentLike = Document["components"][number];
type ValueKind = AlignmentKind | "document";

function error<T>(code: string, message: string, details?: Record<string, unknown>): ExplorationResult<T> {
  return { ok: false, error: { code, message, ...(details ? { details } : {}) } };
}

function collectNodes(doc: Document): Map<string, NodeLike> {
  const map = new Map<string, NodeLike>();
  for (const page of doc.manifest.pages) {
    for (const node of page.nodes) map.set(node.id.value, node);
  }
  for (const component of doc.components) {
    for (const node of component.nodes) map.set(node.id.value, node);
  }
  return map;
}

function collectTokens(doc: Document): Map<string, TokenLike> {
  return new Map(doc.tokens.map((token) => [token.id.value, token]));
}

function collectComponents(doc: Document): Map<string, ComponentLike> {
  return new Map(doc.components.map((component) => [component.id.value, component]));
}

function kindOfId(
  id: string,
  doc: Document,
  base: Document,
): ValueKind {
  if (collectNodes(doc).has(id) || collectNodes(base).has(id)) return "node";
  if (collectTokens(doc).has(id) || collectTokens(base).has(id)) return "token";
  if (collectComponents(doc).has(id) || collectComponents(base).has(id)) return "component";
  return "document";
}

function canonicalValue(kind: ValueKind, doc: Document, id: string): string | null {
  switch (kind) {
    case "node": {
      const node = collectNodes(doc).get(id);
      return node ? canonicalJson(node) : null;
    }
    case "token": {
      const token = collectTokens(doc).get(id);
      return token ? canonicalJson(token) : null;
    }
    case "component": {
      const component = collectComponents(doc).get(id);
      return component ? canonicalJson(component) : null;
    }
    case "document":
      return canonicalJson(doc.manifest.artwork_theme ?? null);
  }
}

function parseCanonical(value: string | null): unknown {
  return value === null ? null : (JSON.parse(value) as unknown);
}

async function hashValue(value: string | null): Promise<string> {
  if (value === null) return ABSENT_HASH;
  return sha256Hex(value);
}

async function hashDocument(doc: Document): Promise<string> {
  return sha256Hex(canonicalJson(doc));
}

function operationTargetIds(op: Operation, documentId: string): string[] {
  switch (op.kind) {
    case "CreateNode":
      return [op.node.id.value];
    case "UpdateNode":
    case "DeleteNode":
    case "SetLayout":
    case "SetStyle":
      return [op.id.value];
    case "CreateToken":
      return [op.token.id.value];
    case "UpdateToken":
    case "DeleteToken":
      return [op.id.value];
    case "CreateComponent":
      return [op.component.id.value];
    case "UpdateComponent":
    case "DeleteComponent":
      return [op.id.value];
    case "SetArtworkTheme":
      return [documentId];
    default:
      return [];
  }
}

function validRequirementLink(link: DirectionRequirementLink): boolean {
  return (
    typeof link.requirementId === "string" &&
    link.requirementId.trim().length > 0 &&
    ((link.nodeIds?.length ?? 0) > 0 || (link.tokenIds?.length ?? 0) > 0)
  );
}

export class ExplorationBoard {
  private readonly baseDocument: Document;
  private readonly baseRevision: Revision;
  private readonly baseHashPromise: Promise<string>;
  private readonly branches = new Map<string, ExplorationBranch>();
  private readonly engine = new ProposalEngine();
  private readonly brief: BriefDocument | null;

  constructor(base: Document, options: ExplorationBoardOptions = {}) {
    this.baseDocument = structuredClone(base) as Document;
    this.baseRevision = base.manifest.revision;
    this.baseHashPromise = sha256Hex(canonicalJson(this.baseDocument));
    this.brief = options.brief ? (structuredClone(options.brief) as BriefDocument) : null;
  }

  async getBaseHash(): Promise<string> {
    return this.baseHashPromise;
  }

  getBaseDocument(): Document {
    return structuredClone(this.baseDocument) as Document;
  }

  async getBaseSnapshot(): Promise<BaseSnapshot> {
    return { revision: this.baseRevision, hash: await this.baseHashPromise };
  }

  getBranch(branchId: string): ExplorationBranch | undefined {
    return this.branches.get(branchId);
  }

  listBranches(): ExplorationBranch[] {
    return Array.from(this.branches.values()).sort((a, b) => a.id.localeCompare(b.id));
  }

  /** Create one direction branch from the immutable base revision. */
  async createBranch(input: ExplorationDirectionInput): Promise<ExplorationResult<ExplorationBranch>> {
    const built = await this.buildBranch(input);
    if (!built.ok) return built;
    this.branches.set(built.value.id, built.value);
    return built;
  }

  /**
   * Create at least 3 materially distinct directions from the same immutable
   * base revision. Fails when two directions derive the same document.
   */
  async createDirections(
    inputs: ExplorationDirectionInput[],
  ): Promise<ExplorationResult<ExplorationBranch[]>> {
    if (inputs.length < 3) {
      return error(
        "TOO_FEW_DIRECTIONS",
        `Exploration requires at least 3 directions (got ${inputs.length}).`,
      );
    }
    const built: ExplorationBranch[] = [];
    const ids = new Set<string>();
    for (const input of inputs) {
      if (ids.has(input.id)) {
        return error("DUPLICATE_BRANCH_ID", `Duplicate direction id "${input.id}".`);
      }
      ids.add(input.id);
      const branch = await this.buildBranch(input);
      if (!branch.ok) return branch;
      built.push(branch.value);
    }
    const contentHashes = new Set(built.map((branch) => branch.content_hash));
    if (contentHashes.size !== built.length) {
      return error(
        "DIRECTIONS_NOT_DISTINCT",
        "Directions must derive materially distinct documents from the shared base revision.",
        {
          content_hashes: built.map((branch) => ({
            branch_id: branch.id,
            content_hash: branch.content_hash,
          })),
        },
      );
    }
    for (const branch of built) {
      this.branches.set(branch.id, branch);
    }
    return { ok: true, value: built };
  }

  /**
   * Apply additional operations to one branch only. Base and other branches
   * are untouched. Approved branches return to draft until re-approved.
   */
  async editBranch(
    branchId: string,
    operations: Operation[],
  ): Promise<ExplorationResult<ExplorationBranch>> {
    const branch = this.branches.get(branchId);
    if (!branch) return error("BRANCH_NOT_FOUND", `Branch "${branchId}" not found.`);
    if (branch.status === "rejected" || branch.status === "archived" || branch.status === "merged") {
      return error("BRANCH_NOT_EDITABLE", `Branch "${branchId}" is ${branch.status}.`);
    }
    if (operations.length === 0) {
      return error("EMPTY_OPERATIONS", "Branch edit requires at least one operation.");
    }
    const nextOps = [...branch.operations, ...operations];
    const preview = await this.derive(this.baseDocument, nextOps);
    if (!preview.ok) return preview;
    const updated: ExplorationBranch = {
      ...branch,
      operations: nextOps,
      document: preview.value.document,
      diff: preview.value.diff,
      content_hash: await hashDocument(preview.value.document),
      edit_count: branch.edit_count + 1,
      status: "draft",
      updated_at: new Date().toISOString(),
    };
    delete updated.merged_change_ids;
    this.branches.set(branchId, updated);
    return { ok: true, value: updated };
  }

  approveBranch(branchId: string): ExplorationResult<ExplorationBranch> {
    const branch = this.branches.get(branchId);
    if (!branch) return error("BRANCH_NOT_FOUND", `Branch "${branchId}" not found.`);
    if (branch.status !== "draft") {
      return error("BRANCH_NOT_DRAFT", `Branch "${branchId}" is ${branch.status}.`);
    }
    branch.status = "approved";
    branch.updated_at = new Date().toISOString();
    return { ok: true, value: branch };
  }

  /** Reject a branch. Base document and base hash stay unchanged. */
  rejectBranch(branchId: string): ExplorationResult<ExplorationBranch> {
    const branch = this.branches.get(branchId);
    if (!branch) return error("BRANCH_NOT_FOUND", `Branch "${branchId}" not found.`);
    if (branch.status === "merged") {
      return error("BRANCH_ALREADY_MERGED", `Branch "${branchId}" already merged.`);
    }
    branch.status = "rejected";
    branch.updated_at = new Date().toISOString();
    return { ok: true, value: branch };
  }

  archiveBranch(branchId: string): ExplorationResult<ExplorationBranch> {
    const branch = this.branches.get(branchId);
    if (!branch) return error("BRANCH_NOT_FOUND", `Branch "${branchId}" not found.`);
    if (branch.status === "merged") {
      return error("BRANCH_ALREADY_MERGED", `Branch "${branchId}" already merged.`);
    }
    branch.status = "archived";
    branch.updated_at = new Date().toISOString();
    return { ok: true, value: branch };
  }

  /**
   * Compare directions from actual derived documents and operation diffs.
   * Alignment keys are stable node IDs, token IDs and brief requirement IDs.
   */
  async compareDirections(branchIds?: string[]): Promise<ExplorationResult<ExplorationComparison>> {
    const branches = branchIds
      ? branchIds.map((id) => this.branches.get(id))
      : this.listBranches();
    for (let i = 0; i < branches.length; i += 1) {
      const branch = branches[i];
      if (!branch) {
        return error("BRANCH_NOT_FOUND", `Branch "${branchIds![i]}" not found.`);
      }
    }
    const selected = branches as ExplorationBranch[];
    if (selected.length === 0) {
      return error("NO_BRANCHES", "No branches to compare.");
    }

    const baseHash = await this.getBaseHash();
    const baseNodes = collectNodes(this.baseDocument);
    const baseTokens = collectTokens(this.baseDocument);
    const baseComponents = collectComponents(this.baseDocument);
    const baseHashes = new Map<string, string>();
    const hashCache = new Map<string, string>();
    const cachedHash = async (value: string | null): Promise<string> => {
      const key = value ?? "\0absent";
      const cached = hashCache.get(key);
      if (cached !== undefined) return cached;
      const hashed = await hashValue(value);
      hashCache.set(key, hashed);
      return hashed;
    };

    const actualDiffs = new Map<string, ProposalDiff>();
    for (const branch of selected) {
      actualDiffs.set(branch.id, computeProposalDiff(this.baseDocument, branch.document));
    }

    const changedByKind = (branch: ExplorationBranch): Record<AlignmentKind, Set<string>> => {
      const diff = actualDiffs.get(branch.id)!;
      const result: Record<AlignmentKind, Set<string>> = {
        node: new Set<string>(),
        token: new Set<string>(),
        component: new Set<string>(),
      };
      for (const id of [...diff.added_ids, ...diff.removed_ids, ...diff.modified_ids]) {
        const kind = kindOfId(id.value, branch.document, this.baseDocument);
        if (kind !== "document") result[kind].add(id.value);
      }
      return result;
    };

    const changes = new Map<string, Record<AlignmentKind, Set<string>>>();
    for (const branch of selected) changes.set(branch.id, changedByKind(branch));

    const alignments = async (kind: AlignmentKind): Promise<IdAlignment[]> => {
      const union = new Set<string>();
      for (const set of changes.values()) {
        for (const id of set[kind]) union.add(id);
      }
      const out: IdAlignment[] = [];
      for (const id of Array.from(union).sort()) {
        const baseValue =
          kind === "node"
            ? (baseNodes.has(id) ? canonicalJson(baseNodes.get(id)) : null)
            : kind === "token"
              ? (baseTokens.has(id) ? canonicalJson(baseTokens.get(id)) : null)
              : baseComponents.has(id)
                ? canonicalJson(baseComponents.get(id))
                : null;
        let baseHashValue = baseHashes.get(`${kind}:${id}`);
        if (baseHashValue === undefined) {
          baseHashValue = await cachedHash(baseValue);
          baseHashes.set(`${kind}:${id}`, baseHashValue);
        }
        const cells: Record<string, ChangeStatusCell> = {};
        const changedBy: string[] = [];
        const resultHashes = new Set<string>();
        for (const branch of selected) {
          const value = canonicalValue(kind, branch.document, id);
          const valueHash = await cachedHash(value);
          const changed = changes.get(branch.id)![kind].has(id);
          let status: ChangeStatusCell["status"] = "unchanged";
          if (changed) {
            changedBy.push(branch.id);
            resultHashes.add(valueHash);
            if (baseValue === null && value !== null) status = "added";
            else if (baseValue !== null && value === null) status = "removed";
            else status = "modified";
          }
          cells[branch.id] = { status, changed, value_hash: valueHash };
        }
        out.push({
          id,
          kind,
          base_value_hash: baseHashValue,
          branches: cells,
          changed_by: changedBy,
          same_result: resultHashes.size <= 1,
        });
      }
      return out;
    };

    const nodes = await alignments("node");
    const tokens = await alignments("token");

    const requirementIds = new Set<string>();
    for (const branch of selected) {
      for (const link of branch.requirement_links) requirementIds.add(link.requirementId);
    }
    const briefRequirementIds = this.brief
      ? new Set(this.brief.requirements.map((requirement) => requirement.id))
      : null;
    const exceptions: ComparisonException[] = [];
    for (const branch of selected) {
      if (branch.base_revision !== this.baseRevision || branch.base_hash !== baseHash) {
        exceptions.push({
          code: "STALE_REVISION",
          message: `Branch "${branch.id}" was built on revision ${branch.base_revision}, not current base ${this.baseRevision}.`,
          branchId: branch.id,
        });
      }
      if (!branch.rationale.trim()) {
        exceptions.push({
          code: "MISSING_RATIONALE",
          message: `Branch "${branch.id}" has no rationale.`,
          branchId: branch.id,
        });
      }
    }

    const requirements: RequirementAlignment[] = [];
    for (const requirementId of Array.from(requirementIds).sort()) {
      if (briefRequirementIds && !briefRequirementIds.has(requirementId)) {
        exceptions.push({
          code: "UNKNOWN_REQUIREMENT",
          message: `Requirement "${requirementId}" is not in the linked brief.`,
          requirementId,
        });
      }
      const branchCells: RequirementAlignment["branches"] = {};
      const addressedBy: string[] = [];
      for (const branch of selected) {
        const links = branch.requirement_links.filter((link) => link.requirementId === requirementId);
        if (links.length === 0) {
          branchCells[branch.id] = {
            linked: false,
            addressed: false,
            changedNodeIds: [],
            changedTokenIds: [],
          };
          continue;
        }
        const scopeNodes = new Set<string>();
        const scopeTokens = new Set<string>();
        for (const link of links) {
          for (const id of link.nodeIds ?? []) scopeNodes.add(id);
          for (const id of link.tokenIds ?? []) scopeTokens.add(id);
          if (!validRequirementLink(link)) {
            exceptions.push({
              code: "UNSCOPED_REQUIREMENT_LINK",
              message: `Requirement link "${requirementId}" on branch "${branch.id}" has no node or token scope.`,
              branchId: branch.id,
              requirementId,
            });
          }
        }
        const branchChanges = changes.get(branch.id)!;
        const changedNodeIds = Array.from(scopeNodes)
          .filter((id) => branchChanges.node.has(id))
          .sort();
        const changedTokenIds = Array.from(scopeTokens)
          .filter((id) => branchChanges.token.has(id))
          .sort();
        const addressed = changedNodeIds.length > 0 || changedTokenIds.length > 0;
        if (addressed) addressedBy.push(branch.id);
        branchCells[branch.id] = {
          linked: true,
          addressed,
          changedNodeIds,
          changedTokenIds,
        };
      }
      const unequal = addressedBy.length > 0 && addressedBy.length < selected.length;
      requirements.push({
        requirementId,
        branches: branchCells,
        addressed_by: addressedBy,
        unequal_coverage: unequal,
      });
      if (unequal) {
        exceptions.push({
          code: "UNEQUAL_REQUIREMENT_COVERAGE",
          message: `Requirement "${requirementId}" is addressed by ${addressedBy.join(", ")} only.`,
          requirementId,
        });
      }
    }

    const pairwise: PairwiseComparison[] = [];
    let divergentCount = 0;
    for (let i = 0; i < selected.length; i += 1) {
      for (let j = i + 1; j < selected.length; j += 1) {
        const a = selected[i]!;
        const b = selected[j]!;
        const aAlignments = [...nodes, ...tokens].filter((entry) =>
          entry.changed_by.includes(a.id) && entry.changed_by.includes(b.id),
        );
        const common = aAlignments.map((entry) => entry.id).sort();
        const divergent = aAlignments
          .filter((entry) => entry.branches[a.id]!.value_hash !== entry.branches[b.id]!.value_hash)
          .map((entry) => entry.id)
          .sort();
        const sharedSame = aAlignments
          .filter((entry) => entry.branches[a.id]!.value_hash === entry.branches[b.id]!.value_hash)
          .map((entry) => entry.id)
          .sort();
        divergentCount += divergent.length;
        pairwise.push({
          a: a.id,
          b: b.id,
          common_changed_ids: common,
          divergent_ids: divergent,
          shared_same_ids: sharedSame,
        });
      }
    }

    const summaries: BranchSummary[] = [];
    for (const branch of selected) {
      const diff = computeProposalDiff(this.baseDocument, branch.document);
      const branchChanges = changes.get(branch.id)!;
      summaries.push({
        id: branch.id,
        name: branch.name,
        status: branch.status,
        base_revision: branch.base_revision,
        base_hash: branch.base_hash,
        content_hash: branch.content_hash,
        operations: branch.operations.length,
        added_ids: diff.added_ids.map((id) => id.value).sort(),
        removed_ids: diff.removed_ids.map((id) => id.value).sort(),
        modified_ids: diff.modified_ids.map((id) => id.value).sort(),
        node_change_ids: Array.from(branchChanges.node).sort(),
        token_change_ids: Array.from(branchChanges.token).sort(),
        component_change_ids: Array.from(branchChanges.component).sort(),
      });
    }

    const distinctHashes = new Set(selected.map((branch) => branch.content_hash));
    const allShareBase = selected.every(
      (branch) => branch.base_revision === this.baseRevision && branch.base_hash === baseHash,
    );
    return {
      ok: true,
      value: {
        schema: "layouthero-c6-02-comparison-v1",
        base_revision: this.baseRevision,
        base_hash: baseHash,
        branches: summaries,
        nodes,
        tokens,
        requirements,
        pairwise,
        exceptions,
        summary: {
          branch_count: selected.length,
          distinct_content_hashes: distinctHashes.size,
          materially_distinct: distinctHashes.size === selected.length,
          all_share_base: allShareBase,
          divergent_id_count: divergentCount,
        },
      },
    };
  }

  /**
   * Preview a merge of selected parts of branches before applying it.
   * Reports conflicting overlapping node/token edits. Does not touch any document.
   */
  async previewMerge(
    selections: MergeSelectionPart[],
  ): Promise<ExplorationResult<MergePreview>> {
    if (selections.length === 0) {
      return error("EMPTY_SELECTION", "Select at least one branch part to merge.");
    }
    const seenBranches = new Set<string>();
    const resolved: Array<{
      branch: ExplorationBranch;
      changeIds: string[];
      operations: Operation[];
    }> = [];
    for (const selection of selections) {
      if (seenBranches.has(selection.branch_id)) {
        return error(
          "DUPLICATE_BRANCH_SELECTION",
          `Branch "${selection.branch_id}" selected more than once.`,
        );
      }
      seenBranches.add(selection.branch_id);
      const branch = this.branches.get(selection.branch_id);
      if (!branch) {
        return error("BRANCH_NOT_FOUND", `Branch "${selection.branch_id}" not found.`);
      }
      if (branch.status === "rejected" || branch.status === "archived") {
        return error("BRANCH_NOT_ACTIVE", `Branch "${branch.id}" is ${branch.status}.`);
      }
      const allChangeIds = new Set(
        [...branch.diff.added_ids, ...branch.diff.removed_ids, ...branch.diff.modified_ids].map(
          (id) => id.value,
        ),
      );
      let changeIds: string[];
      if (selection.change_ids) {
        if (selection.change_ids.length === 0) {
          return error(
            "EMPTY_CHANGE_SELECTION",
            `Selection for branch "${branch.id}" has no change_ids.`,
          );
        }
        for (const id of selection.change_ids) {
          if (!allChangeIds.has(id)) {
            return error(
              "UNKNOWN_CHANGE_ID",
              `Change id "${id}" is not a change in branch "${branch.id}".`,
            );
          }
        }
        changeIds = [...selection.change_ids].sort();
      } else {
        changeIds = Array.from(allChangeIds).sort();
      }
      const selectedSet = new Set(changeIds);
      const operations = branch.operations.filter((op) =>
        operationTargetIds(op, branch.document.manifest.document_id.value).some((id) =>
          selectedSet.has(id),
        ),
      );
      if (changeIds.length > 0 && operations.length === 0) {
        return error(
          "SELECTION_HAS_NO_OPERATIONS",
          `Selected changes in branch "${branch.id}" map to no operations.`,
        );
      }
      resolved.push({ branch, changeIds, operations: structuredClone(operations) as Operation[] });
    }

    const selectedChangeIds: Record<string, string[]> = {};
    for (const part of resolved) selectedChangeIds[part.branch.id] = part.changeIds;

    const conflicts: MergeConflict[] = [];
    const identicalOverlaps: MergeOverlap[] = [];
    const snapshots = new Map<
      string,
      { kind: ValueKind; id: string; branches: string[]; values: Map<string, string | null> }
    >();

    const allOperations: Operation[] = [];
    for (const part of resolved) {
      if (part.operations.length === 0) continue;
      const preview = this.engine.previewOperations(this.baseDocument, part.operations);
      if (!preview.ok) {
        return error(
          "INVALID_SELECTION",
          `Selected operations for branch "${part.branch.id}" do not apply to base: ${preview.error.message}`,
        );
      }
      for (const id of part.changeIds) {
        const kind = kindOfId(id, part.branch.document, this.baseDocument);
        const canonicalKey =
          kind === "document" ? this.baseDocument.manifest.document_id.value : id;
        const key = `${kind}:${canonicalKey}`;
        const existing = snapshots.get(key) ?? {
          kind,
          id: canonicalKey,
          branches: [],
          values: new Map<string, string | null>(),
        };
        existing.branches.push(part.branch.id);
        existing.values.set(
          part.branch.id,
          canonicalValue(kind, preview.value.document, canonicalKey),
        );
        snapshots.set(key, existing);
      }
      allOperations.push(...part.operations);
    }

    for (const snapshot of snapshots.values()) {
      if (snapshot.branches.length < 2) continue;
      const distinct = new Set(
        Array.from(snapshot.values.values()).map((value) => value ?? "\0absent"),
      );
      if (distinct.size <= 1) {
        if (snapshot.kind !== "document") {
          identicalOverlaps.push({
            kind: snapshot.kind,
            id: snapshot.id,
            branches: [...snapshot.branches].sort(),
          });
        }
        continue;
      }
      const values: Record<string, unknown> = {};
      const valueHashes: Record<string, string> = {};
      for (const branchId of snapshot.branches) {
        const raw = snapshot.values.get(branchId) ?? null;
        values[branchId] = parseCanonical(raw);
        valueHashes[branchId] = await hashValue(raw);
      }
      conflicts.push({
        kind: snapshot.kind === "document" ? "document" : snapshot.kind,
        id: snapshot.id,
        branches: [...snapshot.branches].sort(),
        message: `Overlapping ${snapshot.kind} edit on "${snapshot.id}" differs between ${snapshot.branches.join(", ")}.`,
        values,
        value_hashes: valueHashes,
      });
    }

    let mergedDocument: Document | null = null;
    let mergedDiff: ProposalDiff | null = null;
    let mergedHash: string | null = null;
    if (allOperations.length > 0) {
      const combined = this.engine.previewOperations(this.baseDocument, allOperations);
      if (!combined.ok) {
        conflicts.push({
          kind: "dependency",
          id: "operations",
          branches: resolved.map((part) => part.branch.id),
          message: `Selected operations do not combine: ${combined.error.message}`,
          values: {},
          value_hashes: {},
        });
      } else {
        const validation = validateStrict(combined.value.document);
        if (!validation.ok) {
          conflicts.push({
            kind: "dependency",
            id: "document",
            branches: resolved.map((part) => part.branch.id),
            message: `Combined document fails validation: ${validation.error.message}`,
            values: {},
            value_hashes: {},
          });
        } else {
          mergedDocument = combined.value.document;
          mergedDiff = computeProposalDiff(this.baseDocument, mergedDocument);
          mergedHash = await hashDocument(mergedDocument);
        }
      }
    }
    const clean = conflicts.length === 0 && mergedDocument !== null;
    return {
      ok: true,
      value: {
        selections: selections.map((selection) => ({
          branch_id: selection.branch_id,
          ...(selection.change_ids ? { change_ids: [...selection.change_ids] } : {}),
        })),
        selected_change_ids: selectedChangeIds,
        operations: allOperations,
        merged_document: clean ? mergedDocument : null,
        diff: clean ? mergedDiff : null,
        document_hash: clean ? mergedHash : null,
        conflicts,
        identical_overlaps: identicalOverlaps,
        clean,
      },
    };
  }

  /**
   * Merge selected approved branch changes against an expected revision.
   * Only selected operations are proposed and applied through ProposalEngine.
   * Rejects stale revision, unapproved branches and unresolved conflicts.
   */
  async mergeSelected(
    store: DocumentStore,
    selections: MergeSelectionPart[],
    expectedRevision: Revision,
    actorId?: string,
    proposalId?: string,
  ): Promise<ExplorationResult<MergeResult>> {
    if (selections.length === 0) {
      return error("EMPTY_SELECTION", "Select at least one branch part to merge.");
    }
    const currentRevision = store.getRevision();
    if (currentRevision !== expectedRevision) {
      return error(
        "STALE_CONFLICT",
        `Merge expected revision ${expectedRevision}, but document is at ${currentRevision}.`,
        { expected_revision: expectedRevision, current_revision: currentRevision },
      );
    }
    if (expectedRevision !== this.baseRevision) {
      return error(
        "STALE_CONFLICT",
        `Merge expected revision ${expectedRevision}, but branches were created on base ${this.baseRevision}.`,
        { expected_revision: this.baseRevision, current_revision: expectedRevision },
      );
    }
    const baseHash = await this.getBaseHash();
    const storeDoc = store.getDocument();
    if ((await hashDocument(storeDoc)) !== baseHash) {
      return error(
        "STALE_CONFLICT",
        "Document content at expected revision differs from the immutable branch base.",
        { expected_revision: expectedRevision, current_revision: currentRevision },
      );
    }
    for (const selection of selections) {
      const branch = this.branches.get(selection.branch_id);
      if (!branch) {
        return error("BRANCH_NOT_FOUND", `Branch "${selection.branch_id}" not found.`);
      }
      if (branch.status !== "approved") {
        return error(
          "BRANCH_NOT_APPROVED",
          `Branch "${branch.id}" is ${branch.status}; approve it before merge.`,
        );
      }
      if (branch.base_revision !== expectedRevision || branch.base_hash !== baseHash) {
        return error(
          "STALE_CONFLICT",
          `Branch "${branch.id}" was built on a different base revision or content.`,
          { expected_revision: branch.base_revision, current_revision: expectedRevision },
        );
      }
    }

    const preview = await this.previewMerge(selections);
    if (!preview.ok) return preview;
    if (!preview.value.clean || !preview.value.merged_document || !preview.value.diff) {
      return error(
        "MERGE_CONFLICT",
        "Selected changes conflict; resolve conflicts before merge.",
        { conflicts: preview.value.conflicts as unknown as Record<string, unknown>[] },
      );
    }

    const context: TaskContext = {
      brief: "C6-02: merge selected approved branch changes",
      selectedFrameIds: (preview.value.diff.affected_frame_ids ?? []).map((id) => id.value),
      selectedTokenIds: [],
      assetIds: [],
      revision: String(expectedRevision),
      previewSizeEstimate: preview.value.operations.length * 50,
    };
    const created = this.engine.createProposal(
      storeDoc,
      preview.value.operations,
      context,
      proposalId,
    );
    if (!created.ok) {
      return error(created.error.code, created.error.message);
    }
    const applied = this.engine.applyProposal(store, created.value.id, actorId);
    if (!applied.ok) {
      return error(applied.error.code, applied.error.message);
    }
    const now = new Date().toISOString();
    for (const selection of selections) {
      const branch = this.branches.get(selection.branch_id)!;
      branch.status = "merged";
      branch.merged_change_ids = preview.value.selected_change_ids[selection.branch_id] ?? [];
      branch.updated_at = now;
    }
    return {
      ok: true,
      value: {
        proposal: created.value,
        merge: applied.value,
        merged_change_ids: preview.value.selected_change_ids,
        preview: preview.value,
      },
    };
  }

  private async buildBranch(
    input: ExplorationDirectionInput,
  ): Promise<ExplorationResult<ExplorationBranch>> {
    if (!input.id.trim()) {
      return error("INVALID_BRANCH", "Direction id is required.");
    }
    if (this.branches.has(input.id)) {
      return error("DUPLICATE_BRANCH_ID", `Branch "${input.id}" already exists.`);
    }
    if (!input.rationale.trim()) {
      return error(
        "MISSING_RATIONALE",
        `Direction "${input.id}" requires a rationale.`,
      );
    }
    if (!input.name.trim()) {
      return error("INVALID_BRANCH", `Direction "${input.id}" requires a name.`);
    }
    if (input.operations.length === 0) {
      return error("EMPTY_OPERATIONS", `Direction "${input.id}" requires at least one operation.`);
    }
    const links = structuredClone(input.requirements ?? []) as DirectionRequirementLink[];
    if (this.brief) {
      const known = new Set(this.brief.requirements.map((requirement) => requirement.id));
      for (const link of links) {
        if (!known.has(link.requirementId)) {
          return error(
            "UNKNOWN_REQUIREMENT",
            `Requirement "${link.requirementId}" is not in the linked brief.`,
          );
        }
      }
    }
    const derived = await this.derive(this.baseDocument, input.operations);
    if (!derived.ok) return derived;
    const now = new Date().toISOString();
    const baseHash = await this.getBaseHash();
    const branch: ExplorationBranch = {
      id: input.id,
      name: input.name,
      rationale: input.rationale,
      tradeoffs: input.tradeoffs,
      base_revision: this.baseRevision,
      base_hash: baseHash,
      status: "draft",
      operations: structuredClone(input.operations) as Operation[],
      document: derived.value.document,
      diff: derived.value.diff,
      content_hash: await hashDocument(derived.value.document),
      requirement_links: links,
      edit_count: 1,
      created_at: now,
      updated_at: now,
    };
    return { ok: true, value: branch };
  }

  private async derive(
    base: Document,
    operations: Operation[],
  ): Promise<ExplorationResult<{ document: Document; diff: ProposalDiff }>> {
    const preview = this.engine.previewOperations(base, operations);
    if (!preview.ok) {
      return error("INVALID_OPERATION", preview.error.message);
    }
    const validation = validateStrict(preview.value.document);
    if (!validation.ok) {
      return error(
        "INVALID_DOCUMENT",
        `Derived branch document is invalid: ${validation.error.message}`,
      );
    }
    return {
      ok: true,
      value: { document: preview.value.document, diff: preview.value.diff },
    };
  }
}

