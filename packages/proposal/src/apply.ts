// Proposal engine — M3-05.
// createProposal (isolated diff, no mutation), applyProposal (via DocumentStore,
// stale-conflict guard, dependency-safe), rejectProposal, undoProposal.
import type { DocumentStore, Batch, Operation, ApplyResult, Document, Id } from "@layouthero/core";
import type {
  TaskContext,
} from "@layouthero/task-composer";
import { computeProposalDiff } from "./diff";
import type {
  Proposal,
  ProposalDiff,
  ProposalEngineOptions,
  ProposalPreview,
  ProposalResult,
  StaleConflict,
} from "./types";

export class ProposalEngine {
  private proposals = new Map<string, Proposal>();
  private readonly options: Required<ProposalEngineOptions>;

  constructor(options: ProposalEngineOptions = {}) {
    this.options = {
      max_operations: options.max_operations ?? 500,
      require_approval: options.require_approval ?? true,
      default_actor_id: options.default_actor_id ?? "local-owner",
    };
  }

  /**
   * Build an isolated preview document (deep clone, base untouched) plus its diff.
   * Used for visual before/after diff previews; never stores a proposal.
   */
  previewOperations(base: Document, operations: Operation[]): ProposalResult<ProposalPreview> {
    if (operations.length === 0) {
      return {
        ok: false,
        error: { code: "EMPTY_OPERATIONS", message: "Proposal requires at least one operation." },
      };
    }
    if (operations.length > this.options.max_operations) {
      return {
        ok: false,
        error: {
          code: "OPERATIONS_EXCEED_LIMIT",
          message: `Proposal exceeds max ${this.options.max_operations} operations (got ${operations.length}).`,
        },
      };
    }

    const proposed = structuredClone(base) as Document;
    for (const op of operations) {
      const err = this.applyOperationToDoc(proposed, op);
      if (err) {
        return { ok: false, error: { code: "INVALID_OPERATION", message: err } };
      }
    }
    const diff: ProposalDiff = computeProposalDiff(base, proposed);
    return { ok: true, value: { document: proposed, diff } };
  }

  /** Create an isolated proposal diff from a base document and operations. No mutation. */
  createProposal(
    base: Document,
    operations: Operation[],
    context: TaskContext,
    proposalId?: string
  ): ProposalResult {
    const preview = this.previewOperations(base, operations);
    if (!preview.ok) return preview;
    const { diff } = preview.value;
    const id = proposalId ?? `prop-${crypto.randomUUID?.() ?? this.fallbackId()}`;
    const now = new Date().toISOString();
    const proposal: Proposal = {
      id,
      document_id: base.manifest.document_id,
      base_revision: base.manifest.revision,
      context,
      diff,
      operations: [...operations],
      status: "draft",
      created_at: now,
      updated_at: now,
    };
    this.proposals.set(id, proposal);
    return { ok: true, value: proposal };
  }

  /** Get a proposal by id. */
  getProposal(id: string): Proposal | undefined {
    return this.proposals.get(id);
  }

  /** List all proposals, newest first. */
  listProposals(): Proposal[] {
    return Array.from(this.proposals.values()).sort(
      (a, b) => b.updated_at.localeCompare(a.updated_at)
    );
  }

  /** Reject a proposal (marks rejected, no document mutation). */
  rejectProposal(id: string): ProposalResult {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      return { ok: false, error: { code: "PROPOSAL_NOT_FOUND", message: `Proposal "${id}" not found.` } };
    }
    if (proposal.status === "applied") {
      return { ok: false, error: { code: "PROPOSAL_ALREADY_APPLIED", message: `Proposal "${id}" already applied.` } };
    }
    proposal.status = "rejected";
    proposal.updated_at = new Date().toISOString();
    return { ok: true, value: proposal };
  }

  /** Revoke a draft/review proposal before apply (no document mutation). */
  revokeProposal(id: string): ProposalResult {
    const proposal = this.proposals.get(id);
    if (!proposal) {
      return { ok: false, error: { code: "PROPOSAL_NOT_FOUND", message: `Proposal "${id}" not found.` } };
    }
    if (proposal.status !== "draft" && proposal.status !== "review") {
      return { ok: false, error: { code: "PROPOSAL_NOT_DRAFT", message: `Proposal "${id}" is ${proposal.status}.` } };
    }
    proposal.status = "revoked";
    proposal.updated_at = new Date().toISOString();
    return { ok: true, value: proposal };
  }

  /**
   * Apply a proposal through the DocumentStore.
   * Stale-conflict guard: proposal.base_revision must equal store current revision.
   * Dependency-safe: reports dependency_counts in the diff; apply proceeds but caller can inspect.
   */
  applyProposal(
    store: DocumentStore,
    proposalId: string,
    actorId?: string,
    singleUseApprovalId?: string
  ): ProposalResult<ApplyResult> {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      return { ok: false, error: { code: "PROPOSAL_NOT_FOUND", message: `Proposal "${proposalId}" not found.` } };
    }
    if (proposal.status === "applied") {
      return {
        ok: false,
        error: { code: "PROPOSAL_ALREADY_APPLIED", message: `Proposal "${proposalId}" already applied.` },
      };
    }
    if (proposal.status !== "draft" && proposal.status !== "review") {
      return {
        ok: false,
        error: { code: "PROPOSAL_NOT_DRAFT", message: `Proposal "${proposalId}" is ${proposal.status}.` },
      };
    }

    const currentRevision = store.getRevision();
    if (proposal.base_revision !== currentRevision) {
      const stale: StaleConflict = {
        code: "STALE_CONFLICT",
        expected_revision: proposal.base_revision,
        current_revision: currentRevision,
        message: `Proposal "${proposalId}" was built on revision ${proposal.base_revision}, but document is at ${currentRevision}.`,
      };
      return { ok: false, error: stale };
    }

    const batch: Batch = {
      expected_revision: currentRevision,
      operations: [...proposal.operations],
      actor: { id: actorId ?? this.options.default_actor_id, kind: "owner", scopes: ["preview", "write", "undo_redo"] },
      ...(singleUseApprovalId ? { approval: { id: singleUseApprovalId, actor_id: actorId ?? this.options.default_actor_id, expected_revision: currentRevision, operations_digest: "", single_use: true } } : {}),
    };

    const result = store.applyBatch(batch);
    if (!result.ok) {
      return { ok: false, error: { code: result.error.code, message: result.error.message } };
    }

    proposal.status = "applied";
    proposal.updated_at = new Date().toISOString();
    return { ok: true, value: result.value };
  }

  /** Undo the last applied proposal's batch via the store. */
  undoProposal(store: DocumentStore, proposalId: string): ProposalResult<ApplyResult> {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      return { ok: false, error: { code: "PROPOSAL_NOT_FOUND", message: `Proposal "${proposalId}" not found.` } };
    }
    if (proposal.status !== "applied") {
      return { ok: false, error: { code: "PROPOSAL_NOT_APPLIED", message: `Proposal "${proposalId}" is ${proposal.status}.` } };
    }

    const currentRevision = store.getRevision();
    if (proposal.base_revision !== currentRevision - 1) {
      const stale: StaleConflict = {
        code: "STALE_CONFLICT",
        expected_revision: currentRevision - 1,
        current_revision: currentRevision,
        message: `Cannot undo proposal "${proposalId}": document has moved past its applied revision.`,
      };
      return { ok: false, error: stale };
    }

    const result = store.undo({ expected_revision: currentRevision, undo_ref: proposal.base_revision });
    if (!result.ok) {
      return { ok: false, error: { code: result.error.code, message: result.error.message } };
    }

    proposal.status = "superseded";
    proposal.updated_at = new Date().toISOString();
    return { ok: true, value: result.value };
  }

  /** Mark a draft proposal as review-ready (caller inspects diff before apply). */
  setReview(proposalId: string): ProposalResult {
    const proposal = this.proposals.get(proposalId);
    if (!proposal) {
      return { ok: false, error: { code: "PROPOSAL_NOT_FOUND", message: `Proposal "${proposalId}" not found.` } };
    }
    if (proposal.status !== "draft") {
      return { ok: false, error: { code: "PROPOSAL_NOT_DRAFT", message: `Proposal "${proposalId}" is ${proposal.status}.` } };
    }
    proposal.status = "review";
    proposal.updated_at = new Date().toISOString();
    return { ok: true, value: proposal };
  }

  clear(): void {
    this.proposals.clear();
  }

  get size(): number {
    return this.proposals.size;
  }

  // ---- isolated operation application on a cloned document (no store) ----
  private applyOperationToDoc(doc: Document, op: Operation): string | null {
    switch (op.kind) {
      case "CreatePage":
      case "RenamePage":
        return `Unsupported operation kind ${op.kind}`;
      case "CreateNode": {
        if (op.page_id != null) {
          return "Unsupported operation: CreateNode.page_id";
        }
        const idExists = (doc: Document, id: Id): boolean => {
          if (doc.manifest.document_id.value === id.value || doc.manifest.project_id.value === id.value) return true;
          if (doc.manifest.pages.some((p) => p.id.value === id.value || p.nodes.some((n) => n.id.value === id.value))) return true;
          if (doc.tokens.some((t) => t.id.value === id.value)) return true;
          if (doc.components.some((c) => c.id.value === id.value || c.nodes.some((n) => n.id.value === id.value))) return true;
          return false;
        };
        if (idExists(doc, op.node.id)) return `Duplicate node id ${op.node.id.value}`;
        const newNode = structuredClone(op.node);
        if (newNode.parent_id !== null) {
          let loc: { kind: "page" | "component"; index: number } | undefined;
          for (let i = 0; i < doc.manifest.pages.length; i++) {
            if (doc.manifest.pages[i]!.nodes.some((n) => n.id.value === newNode.parent_id!.value)) { loc = { kind: "page", index: i }; break; }
          }
          if (!loc) {
            for (let i = 0; i < doc.components.length; i++) {
              if (doc.components[i]!.nodes.some((n) => n.id.value === newNode.parent_id!.value)) { loc = { kind: "component", index: i }; break; }
            }
          }
          if (!loc) return `Parent node ${newNode.parent_id.value} not found`;
          const nodes = loc.kind === "page" ? doc.manifest.pages[loc.index]!.nodes : doc.components[loc.index]!.nodes;
          nodes.push(newNode);
          const parent = nodes.find((n) => n.id.value === newNode.parent_id!.value);
          if (parent && !parent.children.some((c) => c.value === newNode.id.value)) parent.children.push(structuredClone(newNode.id));
        } else {
          if (doc.manifest.pages.length === 0) return "Document has no pages";
          doc.manifest.pages[0]!.nodes.push(newNode);
          if (!doc.manifest.pages[0]!.ordered_root_ids.some((r) => r.value === newNode.id.value)) {
            doc.manifest.pages[0]!.ordered_root_ids.push(structuredClone(newNode.id));
          }
        }
        return null;
      }
      case "UpdateNode": {
        let found = false;
        for (const page of doc.manifest.pages) {
          const node = page.nodes.find((n) => n.id.value === op.id.value);
          if (node) { Object.assign(node, structuredClone(op.patch)); found = true; break; }
        }
        if (!found) {
          for (const comp of doc.components) {
            const node = comp.nodes.find((n) => n.id.value === op.id.value);
            if (node) { Object.assign(node, structuredClone(op.patch)); found = true; break; }
          }
        }
        if (!found) return `Node ${op.id.value} not found`;
        return null;
      }
      case "DeleteNode": {
        for (const page of doc.manifest.pages) {
          const idx = page.nodes.findIndex((n) => n.id.value === op.id.value);
          if (idx >= 0) { page.nodes.splice(idx, 1); return null; }
        }
        for (const comp of doc.components) {
          const idx = comp.nodes.findIndex((n) => n.id.value === op.id.value);
          if (idx >= 0) { comp.nodes.splice(idx, 1); return null; }
        }
        return `Node ${op.id.value} not found`;
      }
      case "SetLayout": {
        const node = this.findNodeAny(doc, op.id);
        if (!node) return `Node ${op.id.value} not found`;
        node.layout = structuredClone(op.layout);
        return null;
      }
      case "SetStyle": {
        const node = this.findNodeAny(doc, op.id);
        if (!node) return `Node ${op.id.value} not found`;
        node.paint = structuredClone(op.paint);
        return null;
      }
      case "CreateToken": {
        if (doc.tokens.some((t) => t.id.value === op.token.id.value)) return `Duplicate token id ${op.token.id.value}`;
        doc.tokens.push(structuredClone(op.token));
        return null;
      }
      case "UpdateToken": {
        const tok = doc.tokens.find((t) => t.id.value === op.id.value);
        if (!tok) return `Token ${op.id.value} not found`;
        Object.assign(tok, structuredClone(op.patch));
        return null;
      }
      case "DeleteToken": {
        const idx = doc.tokens.findIndex((t) => t.id.value === op.id.value);
        if (idx < 0) return `Token ${op.id.value} not found`;
        doc.tokens.splice(idx, 1);
        return null;
      }
      case "SetArtworkTheme": {
        doc.manifest.artwork_theme = op.theme;
        return null;
      }
      case "CreateComponent": {
        if (doc.components.some((c) => c.id.value === op.component.id.value)) return `Duplicate component id ${op.component.id.value}`;
        doc.components.push(structuredClone(op.component));
        return null;
      }
      case "UpdateComponent": {
        const comp = doc.components.find((c) => c.id.value === op.id.value);
        if (!comp) return `Component ${op.id.value} not found`;
        Object.assign(comp, structuredClone(op.patch));
        return null;
      }
      case "DeleteComponent": {
        const idx = doc.components.findIndex((c) => c.id.value === op.id.value);
        if (idx < 0) return `Component ${op.id.value} not found`;
        doc.components.splice(idx, 1);
        return null;
      }
      default:
        return `Unsupported operation kind ${(op as { kind: string }).kind}`;
    }
  }

  private findNodeAny(doc: Document, id: Id): NonNullable<Document["manifest"]["pages"][number]["nodes"][number]> | undefined {
    for (const page of doc.manifest.pages) {
      const n = page.nodes.find((node) => node.id.value === id.value);
      if (n) return n;
    }
    for (const comp of doc.components) {
      const n = comp.nodes.find((node) => node.id.value === id.value);
      if (n) return n;
    }
    return undefined;
  }

  private fallbackId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]!);
    return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
  }
}
