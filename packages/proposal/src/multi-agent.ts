// Multiple agents — AI12.
// Assigns separate areas and tool sets to several agents, keeps one shared
// spending limit (reserved through the AI04 price table) and requires an
// explicit resolution when two agents change the same field of one target.
// Reuses ExplorationBoard (AI11) for shared-snapshot branches and comparison,
// AI06 operation validation, AI04 cost reporting and ProposalEngine/DocumentStore
// for the final validated command batch with undo/redo.

import {
  canonicalJson,
  sha256Hex,
  type Document,
  type DocumentStore,
  type Id,
  type Operation,
} from "@layouthero/core";
import type { TaskContext } from "@layouthero/task-composer";
import type {
  PriceTable,
  TaskUsageCounts,
} from "@layouthero/provider";
import { computeTaskCost } from "@layouthero/provider";
import { ProposalEngine } from "./apply";
import {
  ExplorationBoard,
  type BaseSnapshot,
  type ExplorationComparison,
  type ExplorationBranch,
} from "./exploration";
import {
  OPERATION_COMMAND_SCHEMA_VERSION,
  validateOperationBatch,
  type OperationValidationIssue,
} from "./operation-validation";

export type AgentTool =
  | "read"
  | "propose"
  | "apply"
  | "write_nodes"
  | "write_tokens"
  | "write_components"
  | "write_pages";

export interface AgentArea {
  id: string;
  /** Root frame IDs; every descendant node in the snapshot belongs to the area. */
  frame_ids?: string[];
  /** Explicit node IDs included in the area. */
  node_ids?: string[];
  /** Explicit token IDs included in the area. */
  token_ids?: string[];
}

export interface SharedBudgetOptions {
  /** Shared spending limit in the currency of the configured price table. */
  limit: number;
  /** AI04 configured price table; never a real-world price source. */
  price_table: PriceTable;
}

export interface BudgetReserveInput {
  agent_id: string;
  provider_id: string;
  model: string;
  usage: TaskUsageCounts;
}

export interface BudgetReservationEntry {
  reservation_id: string;
  agent_id: string;
  provider_id: string;
  model: string;
  status: "approved" | "rejected" | "released";
  amount: number | null;
  error_code?: string;
  message?: string;
  usage: TaskUsageCounts;
}

export interface SharedBudgetReport {
  schema: "layouthero.shared-budget.v1";
  limit: number;
  currency: string;
  price_table_id: string;
  effective_date: string;
  rate_source: "configuration";
  is_real_world_price: false;
  approved_total: number;
  remaining: number;
  all_within_limit: boolean;
  entries: BudgetReservationEntry[];
}

export type BudgetReserveOutcome =
  | { ok: true; entry: BudgetReservationEntry }
  | { ok: false; entry: BudgetReservationEntry; error: { code: string; message: string } };

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function cloneUsage(usage: TaskUsageCounts): TaskUsageCounts {
  return { ...usage };
}

/**
 * Shared budget ledger. Reservation checks the remaining limit and commits the
 * amount synchronously, so concurrent tasks can never over-commit the limit.
 */
export class SharedBudgetLedger {
  private readonly limit: number;
  private readonly priceTable: PriceTable;
  private entries: BudgetReservationEntry[] = [];
  private approvedTotal = 0;
  private sequence = 0;

  constructor(options: SharedBudgetOptions) {
    if (!Number.isFinite(options.limit) || options.limit < 0) {
      throw new Error("Shared budget limit must be a finite non-negative number.");
    }
    if (options.price_table.currency.trim().length === 0) {
      throw new Error("Shared budget price table must have a currency label.");
    }
    this.limit = round6(options.limit);
    this.priceTable = options.price_table;
  }

  get currency(): string {
    return this.priceTable.currency;
  }

  get remaining(): number {
    return round6(this.limit - this.approvedTotal);
  }

  /** Atomically price and reserve budget for one agent task. */
  reserve(input: BudgetReserveInput): BudgetReserveOutcome {
    this.sequence += 1;
    const reservationId = `resv-${this.sequence}`;
    const cost = computeTaskCost(
      [
        {
          id: `estimate-${reservationId}`,
          attempt: 1,
          ok: true,
          provider_id: input.provider_id,
          model: input.model,
          usage: cloneUsage(input.usage),
        },
      ],
      this.priceTable,
    );
    const amount = cost.totals.total;
    if (amount === null) {
      const entry: BudgetReservationEntry = {
        reservation_id: reservationId,
        agent_id: input.agent_id,
        provider_id: input.provider_id,
        model: input.model,
        status: "rejected",
        amount: null,
        error_code: "BUDGET_UNPRICED",
        message: "Reservation cost is unknown; unknown rates are never treated as zero.",
        usage: cloneUsage(input.usage),
      };
      this.entries.push(entry);
      return {
        ok: false,
        entry,
        error: { code: entry.error_code!, message: entry.message! },
      };
    }
    const rounded = round6(amount);
    if (rounded > this.remaining + 1e-9) {
      const entry: BudgetReservationEntry = {
        reservation_id: reservationId,
        agent_id: input.agent_id,
        provider_id: input.provider_id,
        model: input.model,
        status: "rejected",
        amount: rounded,
        error_code: "SHARED_BUDGET_EXCEEDED",
        message: `Reservation ${rounded} ${this.currency} exceeds remaining shared budget ${this.remaining} ${this.currency}.`,
        usage: cloneUsage(input.usage),
      };
      this.entries.push(entry);
      return {
        ok: false,
        entry,
        error: { code: "SHARED_BUDGET_EXCEEDED", message: entry.message! },
      };
    }
    this.approvedTotal = round6(this.approvedTotal + rounded);
    const entry: BudgetReservationEntry = {
      reservation_id: reservationId,
      agent_id: input.agent_id,
      provider_id: input.provider_id,
      model: input.model,
      status: "approved",
      amount: rounded,
      usage: cloneUsage(input.usage),
    };
    this.entries.push(entry);
    return { ok: true, entry: { ...entry, usage: cloneUsage(entry.usage) } };
  }

  /** Release an approved reservation (for example when the task fails before producing changes). */
  release(reservationId: string): boolean {
    const entry = this.entries.find((candidate) => candidate.reservation_id === reservationId);
    if (!entry || entry.status !== "approved" || entry.amount === null) return false;
    entry.status = "released";
    this.approvedTotal = round6(this.approvedTotal - entry.amount);
    return true;
  }

  report(): SharedBudgetReport {
    return {
      schema: "layouthero.shared-budget.v1",
      limit: this.limit,
      currency: this.priceTable.currency,
      price_table_id: this.priceTable.id,
      effective_date: this.priceTable.effective_date,
      rate_source: "configuration",
      is_real_world_price: false,
      approved_total: round6(this.approvedTotal),
      remaining: this.remaining,
      all_within_limit: this.approvedTotal <= this.limit + 1e-9,
      entries: this.entries.map((entry) => ({ ...entry, usage: cloneUsage(entry.usage) })),
    };
  }
}

export interface AgentGeneratedDirection {
  operations: Operation[];
  name?: string;
  rationale?: string;
  tradeoffs?: string;
}

export interface AgentExecutionContext {
  agent_id: string;
  base_revision: number;
  base_hash: string;
  /** Identical snapshot copy of the base document for this agent. */
  snapshot: Document;
  area: { id: string; node_ids: string[]; token_ids: string[] };
  allowed_tools: AgentTool[];
  reservation: {
    reservation_id: string;
    amount: number;
    currency: string;
  } | null;
  signal: AbortSignal;
}

export interface AgentTask {
  id: string;
  area: AgentArea;
  allowed_tools: AgentTool[];
  provider_id: string;
  model: string;
  /** Projected usage used to price the reservation with the AI04 price table. */
  reserved_usage: TaskUsageCounts;
  generate: (
    context: AgentExecutionContext,
  ) => Promise<AgentGeneratedDirection> | AgentGeneratedDirection;
}

export interface MultiAgentOptions extends SharedBudgetOptions {
  timeout_ms?: number;
}

export interface AgentScope {
  id: string;
  node_ids: string[];
  token_ids: string[];
}

export interface AgentRunOutcome {
  agent_id: string;
  status: "completed" | "budget_rejected" | "rejected" | "failed";
  area: AgentScope;
  allowed_tools: AgentTool[];
  reservation_id: string | null;
  reservation_amount: number | null;
  operations: Operation[];
  branch_id?: string;
  error?: {
    code: string;
    message: string;
    issues?: OperationValidationIssue[];
  };
}

export interface AgentFieldValue {
  operation_index: number;
  value: unknown;
  value_hash: string;
}

export interface AgentFieldConflict {
  id: string;
  field_key: string;
  target_id: string;
  field: string;
  agents: string[];
  values: Record<string, AgentFieldValue[]>;
  operations: Array<{ agent_id: string; index: number }>;
}

export interface ResolvedAgentFieldConflict extends AgentFieldConflict {
  resolution: { agent_id: string } | null;
}

export interface AgentBranchSummary {
  agent_id: string;
  branch_id: string;
  base_revision: number;
  base_hash: string;
  content_hash: string;
  added_ids: string[];
  modified_ids: string[];
  removed_ids: string[];
}

export interface MultiAgentRunReport {
  schema: "layouthero.multi-agent-run.v1";
  snapshot: BaseSnapshot;
  agents: AgentRunOutcome[];
  budget: SharedBudgetReport;
  branches: AgentBranchSummary[];
  comparison: ExplorationComparison | null;
  conflicts: AgentFieldConflict[];
}

export type MultiAgentRunOutcome =
  | { ok: true; value: MultiAgentRunReport }
  | {
      ok: false;
      error: { code: string; message: string; details?: Record<string, unknown> };
    };

export interface ApplyResolvedOptions {
  expected_revision: number;
  actor_id?: string;
  proposal_id?: string;
}

export interface ApplyResolvedResult {
  proposal_id: string;
  revision: number;
  changed_ids: Id[];
  applied_operation_count: number;
  dropped_operations: Array<{ agent_id: string; index: number; conflict_id: string }>;
}

export type ApplyResolvedOutcome =
  | { ok: true; value: ApplyResolvedResult }
  | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } };

const TOOL_CATEGORIES: readonly AgentTool[] = [
  "read",
  "propose",
  "apply",
  "write_nodes",
  "write_tokens",
  "write_components",
  "write_pages",
];

const ALL_TOOLS: readonly AgentTool[] = TOOL_CATEGORIES;

function cloneOperation(op: Operation): Operation {
  return structuredClone(op);
}

function collectDocumentNodes(doc: Document): Map<string, { parent_id: Id | null; children: Id[] }> {
  const map = new Map<string, { parent_id: Id | null; children: Id[] }>();
  for (const page of doc.manifest.pages) {
    for (const node of page.nodes) {
      map.set(node.id.value, {
        parent_id: node.parent_id,
        children: node.children.map((child) => child),
      });
    }
  }
  for (const component of doc.components) {
    for (const node of component.nodes) {
      map.set(node.id.value, {
        parent_id: node.parent_id,
        children: node.children.map((child) => child),
      });
    }
  }
  return map;
}

function resolveAgentArea(
  area: AgentArea,
  doc: Document,
): { ok: true; value: AgentScope } | { ok: false; message: string } {
  if (!area.id.trim()) return { ok: false, message: "Agent area requires a non-empty id." };
  const frames = area.frame_ids ?? [];
  const explicitNodes = area.node_ids ?? [];
  const tokens = area.token_ids ?? [];
  if (frames.length === 0 && explicitNodes.length === 0 && tokens.length === 0) {
    return { ok: false, message: `Area "${area.id}" has no frames, nodes or tokens.` };
  }
  const allNodes = collectDocumentNodes(doc);
  const nodeIds = new Set<string>(explicitNodes);
  for (const nodeId of explicitNodes) {
    if (!allNodes.has(nodeId)) {
      return { ok: false, message: `Area "${area.id}" references unknown node "${nodeId}".` };
    }
  }
  for (const frameId of frames) {
    if (!allNodes.has(frameId)) {
      return { ok: false, message: `Area "${area.id}" references unknown frame "${frameId}".` };
    }
    const stack = [frameId];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (seen.has(current)) continue;
      seen.add(current);
      nodeIds.add(current);
      const node = allNodes.get(current);
      if (!node) continue;
      for (const child of node.children) stack.push(child.value);
    }
  }
  const knownTokens = new Set(doc.tokens.map((token) => token.id.value));
  for (const tokenId of tokens) {
    if (!knownTokens.has(tokenId)) {
      return { ok: false, message: `Area "${area.id}" references unknown token "${tokenId}".` };
    }
  }
  return {
    ok: true,
    value: {
      id: area.id,
      node_ids: Array.from(nodeIds).sort(),
      token_ids: Array.from(new Set(tokens)).sort(),
    },
  };
}

function validateTools(tools: readonly AgentTool[]): string | null {
  if (!Array.isArray(tools) || tools.length === 0) {
    return "Agent requires a non-empty tool set.";
  }
  for (const tool of tools) {
    if (!TOOL_CATEGORIES.includes(tool)) {
      return `Unknown agent tool "${String(tool)}".`;
    }
  }
  if (!tools.includes("propose")) {
    return "Agent tool set must include \"propose\" to produce operations.";
  }
  return null;
}

function requiredToolForOperation(op: Operation): AgentTool {
  switch (op.kind) {
    case "CreateNode":
    case "UpdateNode":
    case "MoveNode":
    case "DeleteNode":
    case "SetLayout":
    case "SetStyle":
    case "BindToken":
      return "write_nodes";
    case "CreateToken":
    case "UpdateToken":
    case "DeleteToken":
      return "write_tokens";
    case "CreateComponent":
    case "UpdateComponent":
    case "DeleteComponent":
    case "CreateInstance":
    case "SetOverride":
    case "ResetOverride":
    case "SetInstanceVariant":
    case "SwapInstance":
    case "DetachInstance":
      return "write_components";
    case "CreatePage":
    case "RenamePage":
    case "ReorderPage":
    case "DeletePage":
    case "CreateSection":
    case "RenameSection":
    case "DeleteSection":
    case "SetSectionFrames":
    case "SetArtworkTheme":
      return "write_pages";
  }
}

function operationTargets(op: Operation): {
  nodeIds: string[];
  tokenIds: string[];
  documentLevel: boolean;
} {
  switch (op.kind) {
    case "CreateNode":
      return {
        nodeIds: [
          op.node.id.value,
          ...(op.node.parent_id ? [op.node.parent_id.value] : []),
        ],
        tokenIds: [],
        documentLevel: false,
      };
    case "UpdateNode":
    case "MoveNode":
    case "DeleteNode":
    case "SetLayout":
    case "SetStyle":
      return { nodeIds: [op.id.value], tokenIds: [], documentLevel: false };
    case "BindToken":
      return {
        nodeIds: [op.node_id.value],
        tokenIds: op.token_id ? [op.token_id.value] : [],
        documentLevel: false,
      };
    case "CreateToken":
      return { nodeIds: [], tokenIds: [op.token.id.value], documentLevel: false };
    case "UpdateToken":
    case "DeleteToken":
      return { nodeIds: [], tokenIds: [op.id.value], documentLevel: false };
    case "CreateComponent":
      return {
        nodeIds: op.component.nodes.map((node) => node.id.value),
        tokenIds: [],
        documentLevel: false,
      };
    case "UpdateComponent":
    case "DeleteComponent":
      return {
        nodeIds: [op.id.value],
        tokenIds: [],
        documentLevel: false,
      };
    case "CreateInstance":
      return { nodeIds: [op.id.value], tokenIds: [], documentLevel: false };
    case "SetOverride":
    case "ResetOverride":
    case "SetInstanceVariant":
    case "SwapInstance":
    case "DetachInstance":
      return { nodeIds: [op.instance_id.value], tokenIds: [], documentLevel: false };
    case "CreatePage":
    case "RenamePage":
    case "ReorderPage":
    case "DeletePage":
    case "CreateSection":
    case "RenameSection":
    case "DeleteSection":
    case "SetSectionFrames":
    case "SetArtworkTheme":
      return { nodeIds: [], tokenIds: [], documentLevel: true };
  }
}

function checkAgentScope(
  operations: Operation[],
  area: AgentScope,
  allowedTools: readonly AgentTool[],
): { ok: true } | { ok: false; code: string; message: string } {
  const nodeSet = new Set(area.node_ids);
  const tokenSet = new Set(area.token_ids);
  const toolSet = new Set(allowedTools);
  for (let index = 0; index < operations.length; index += 1) {
    const op = operations[index]!;
    const tool = requiredToolForOperation(op);
    if (!toolSet.has(tool)) {
      return {
        ok: false,
        code: "TOOL_NOT_ALLOWED",
        message: `Operation #${index} (${op.kind}) requires tool "${tool}" which is not in the agent tool set [${allowedTools.join(", ")}].`,
      };
    }
    const targets = operationTargets(op);
    if (targets.documentLevel) {
      return {
        ok: false,
        code: "AREA_VIOLATION",
        message: `Operation #${index} (${op.kind}) targets the document outside the assigned area "${area.id}".`,
      };
    }
    if (op.kind === "CreateNode") {
      const parentAllowed = op.node.parent_id
        ? nodeSet.has(op.node.parent_id.value)
        : false;
      const explicitAllowed = nodeSet.has(op.node.id.value);
      if (!parentAllowed && !explicitAllowed) {
        return {
          ok: false,
          code: "AREA_VIOLATION",
          message: `Operation #${index} (CreateNode) creates "${op.node.id.value}" outside the assigned area "${area.id}".`,
        };
      }
      continue;
    }
    for (const nodeId of targets.nodeIds) {
      if (!nodeSet.has(nodeId)) {
        return {
          ok: false,
          code: "AREA_VIOLATION",
          message: `Operation #${index} (${op.kind}) targets node "${nodeId}" outside the assigned area "${area.id}".`,
        };
      }
    }
    for (const tokenId of targets.tokenIds) {
      if (!tokenSet.has(tokenId)) {
        return {
          ok: false,
          code: "AREA_VIOLATION",
          message: `Operation #${index} (${op.kind}) targets token "${tokenId}" outside the assigned area "${area.id}".`,
        };
      }
    }
  }
  return { ok: true };
}

interface OperationField {
  key: string;
  target_id: string;
  field: string;
  value: unknown;
}

function operationFields(op: Operation): OperationField[] {
  const fields: OperationField[] = [];
  const push = (targetId: string, field: string, value: unknown, prefix = "node"): void => {
    fields.push({ key: `${prefix}:${targetId}.${field}`, target_id: targetId, field, value });
  };
  switch (op.kind) {
    case "CreateNode":
      push(op.node.id.value, "__create", op.node);
      break;
    case "UpdateNode":
      for (const [field, value] of Object.entries(op.patch)) {
        if (value !== undefined) push(op.id.value, field, value);
      }
      break;
    case "MoveNode":
      push(op.id.value, "parent_id", { parent_id: op.parent_id, index: op.index });
      break;
    case "DeleteNode":
      push(op.id.value, "__delete", true);
      break;
    case "SetLayout":
      push(op.id.value, "layout", op.layout);
      break;
    case "SetStyle":
      push(op.id.value, "paint", op.paint);
      break;
    case "BindToken":
      push(op.node_id.value, `binding.${op.property}`, {
        token_id: op.token_id,
        override_key: op.override_key,
      });
      break;
    case "CreateToken":
      push(op.token.id.value, "__create", op.token, "token");
      break;
    case "UpdateToken":
      for (const [field, value] of Object.entries(op.patch)) {
        if (value !== undefined) push(op.id.value, field, value, "token");
      }
      break;
    case "DeleteToken":
      push(op.id.value, "__delete", true, "token");
      break;
    case "CreateComponent":
      push(op.component.id.value, "__create", op.component, "component");
      break;
    case "UpdateComponent":
      for (const [field, value] of Object.entries(op.patch)) {
        if (value !== undefined) push(op.id.value, field, value, "component");
      }
      break;
    case "DeleteComponent":
      push(op.id.value, "__delete", true, "component");
      break;
    case "CreateInstance":
      push(op.id.value, "__create", op, "node");
      break;
    case "SetOverride":
      push(op.instance_id.value, `override.${op.key ?? "*"}`, op.value, "node");
      break;
    case "ResetOverride":
      push(op.instance_id.value, `override.${op.key ?? "*"}.__reset`, true, "node");
      break;
    case "SetInstanceVariant":
      push(op.instance_id.value, "variant", op.variant, "node");
      break;
    case "DetachInstance":
      push(op.instance_id.value, "__detach", true, "node");
      break;
    case "CreatePage":
      push(op.id.value, "__create", { id: op.id, name: op.name }, "page");
      break;
    case "RenamePage":
      push(op.id.value, "name", op.name, "page");
      break;
    case "ReorderPage":
      push(op.id.value, "index", op.index, "page");
      break;
    case "DeletePage":
      push(op.id.value, "__delete", true, "page");
      break;
    case "CreateSection":
      push(op.id.value, "__create", op, "section");
      break;
    case "RenameSection":
      push(op.id.value, "name", op.name, "section");
      break;
    case "DeleteSection":
      push(op.id.value, "__delete", true, "section");
      break;
    case "SetSectionFrames":
      push(op.id.value, "frame_ids", op.frame_ids, "section");
      break;
    case "SetArtworkTheme":
      push("document", "artwork_theme", op.theme, "document");
      break;
  }
  return fields;
}

async function detectFieldConflicts(
  completed: Array<{ agent_id: string; operations: Operation[] }>,
): Promise<AgentFieldConflict[]> {
  interface FieldEntry {
    agent_id: string;
    operation_index: number;
    value: unknown;
    value_hash: string;
  }
  const groups = new Map<
    string,
    { key: string; target_id: string; field: string; entries: FieldEntry[] }
  >();
  for (const agent of completed) {
    for (let index = 0; index < agent.operations.length; index += 1) {
      for (const field of operationFields(agent.operations[index]!)) {
        const valueHash = await sha256Hex(canonicalJson(field.value));
        const group = groups.get(field.key) ?? {
          key: field.key,
          target_id: field.target_id,
          field: field.field,
          entries: [],
        };
        group.entries.push({
          agent_id: agent.agent_id,
          operation_index: index,
          value: structuredClone(field.value),
          value_hash: valueHash,
        });
        groups.set(field.key, group);
      }
    }
  }
  const conflicts: AgentFieldConflict[] = [];
  for (const group of groups.values()) {
    const agents = Array.from(new Set(group.entries.map((entry) => entry.agent_id))).sort();
    if (agents.length < 2) continue;
    const distinctHashes = new Set(group.entries.map((entry) => entry.value_hash));
    if (distinctHashes.size <= 1) continue;
    const values: Record<string, AgentFieldValue[]> = {};
    for (const entry of group.entries) {
      const list = values[entry.agent_id] ?? [];
      list.push({
        operation_index: entry.operation_index,
        value: entry.value,
        value_hash: entry.value_hash,
      });
      values[entry.agent_id] = list;
    }
    conflicts.push({
      id: `conflict-${group.key}`,
      field_key: group.key,
      target_id: group.target_id,
      field: group.field,
      agents,
      values,
      operations: group.entries.map((entry) => ({
        agent_id: entry.agent_id,
        index: entry.operation_index,
      })),
    });
  }
  return conflicts.sort((a, b) => a.field_key.localeCompare(b.field_key));
}

class AgentTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Agent timed out after ${timeoutMs}ms.`);
    this.name = "AgentTimeoutError";
  }
}

async function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number | undefined,
  controller: AbortController,
): Promise<T> {
  if (timeoutMs === undefined) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new AgentTimeoutError(timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function summarizeBranch(branch: ExplorationBranch, agentId: string): AgentBranchSummary {
  return {
    agent_id: agentId,
    branch_id: branch.id,
    base_revision: branch.base_revision,
    base_hash: branch.base_hash,
    content_hash: branch.content_hash,
    added_ids: branch.diff.added_ids.map((id) => id.value).sort(),
    modified_ids: branch.diff.modified_ids.map((id) => id.value).sort(),
    removed_ids: branch.diff.removed_ids.map((id) => id.value).sort(),
  };
}

function cloneConflict(conflict: AgentFieldConflict): AgentFieldConflict {
  return structuredClone(conflict);
}

/**
 * Coordinates several agents against one shared base snapshot, shared budget
 * ledger, per-agent area/tool sets and explicit field conflict resolution.
 */
export class MultiAgentCoordinator {
  private readonly board: ExplorationBoard;
  private readonly ledger: SharedBudgetLedger;
  private readonly engine = new ProposalEngine();
  private readonly timeoutMs: number | undefined;
  private snapshot: BaseSnapshot | null = null;
  private agents = new Map<string, AgentRunOutcome>();
  private conflicts: AgentFieldConflict[] = [];
  private resolutions = new Map<string, { agent_id: string }>();

  constructor(base: Document, options: MultiAgentOptions) {
    this.board = new ExplorationBoard(structuredClone(base) as Document);
    this.ledger = new SharedBudgetLedger({
      limit: options.limit,
      price_table: options.price_table,
    });
    this.timeoutMs = options.timeout_ms;
  }

  /** Run all agent tasks in parallel against the same snapshot and shared limit. */
  async run(tasks: AgentTask[]): Promise<MultiAgentRunOutcome> {
    if (tasks.length === 0) {
      return {
        ok: false,
        error: { code: "NO_AGENTS", message: "At least one agent task is required." },
      };
    }
    const baseDoc = this.board.getBaseDocument();
    const seenIds = new Set<string>();
    const resolvedAreas = new Map<string, AgentScope>();
    for (const task of tasks) {
      if (!task.id.trim()) {
        return {
          ok: false,
          error: { code: "INVALID_AGENT", message: "Agent id is required." },
        };
      }
      if (seenIds.has(task.id)) {
        return {
          ok: false,
          error: { code: "DUPLICATE_AGENT_ID", message: `Duplicate agent id "${task.id}".` },
        };
      }
      seenIds.add(task.id);
      const area = resolveAgentArea(task.area, baseDoc);
      if (!area.ok) {
        return {
          ok: false,
          error: { code: "INVALID_AREA", message: area.message },
        };
      }
      resolvedAreas.set(task.id, area.value);
      const toolsError = validateTools(task.allowed_tools);
      if (toolsError) {
        return {
          ok: false,
          error: { code: "INVALID_TOOLSET", message: toolsError },
        };
      }
    }

    const snapshot = await this.board.getBaseSnapshot();
    this.snapshot = snapshot;
    this.agents = new Map();
    this.conflicts = [];
    this.resolutions = new Map();

    const outcomes = await Promise.all(
      tasks.map((task) => this.runOne(task, resolvedAreas.get(task.id)!, baseDoc, snapshot)),
    );
    for (const outcome of outcomes) this.agents.set(outcome.agent_id, outcome);

    const completedIds = outcomes
      .filter((outcome) => outcome.status === "completed")
      .map((outcome) => outcome.agent_id);
    const branches: AgentBranchSummary[] = [];
    for (const agentId of completedIds) {
      const branch = this.board.getBranch(agentId);
      if (branch) branches.push(summarizeBranch(branch, agentId));
    }
    let comparison: ExplorationComparison | null = null;
    if (completedIds.length > 0) {
      const compared = await this.board.compareDirections(completedIds);
      if (compared.ok) comparison = compared.value;
    }

    const completed = outcomes
      .filter((outcome) => outcome.status === "completed")
      .map((outcome) => ({ agent_id: outcome.agent_id, operations: outcome.operations }));
    this.conflicts = await detectFieldConflicts(completed);

    return {
      ok: true,
      value: {
        schema: "layouthero.multi-agent-run.v1",
        snapshot,
        agents: outcomes,
        budget: this.ledger.report(),
        branches,
        comparison,
        conflicts: this.conflicts.map(cloneConflict),
      },
    };
  }

  private async runOne(
    task: AgentTask,
    area: AgentScope,
    baseDoc: Document,
    snapshot: BaseSnapshot,
  ): Promise<AgentRunOutcome> {
    const baseOutcome: AgentRunOutcome = {
      agent_id: task.id,
      status: "failed",
      area,
      allowed_tools: [...task.allowed_tools],
      reservation_id: null,
      reservation_amount: null,
      operations: [],
    };
    const reservation = this.ledger.reserve({
      agent_id: task.id,
      provider_id: task.provider_id,
      model: task.model,
      usage: task.reserved_usage,
    });
    baseOutcome.reservation_id = reservation.entry.reservation_id;
    baseOutcome.reservation_amount = reservation.entry.amount;
    if (!reservation.ok) {
      return {
        ...baseOutcome,
        status: "budget_rejected",
        error: {
          code: reservation.error.code,
          message: reservation.error.message,
        },
      };
    }

    const controller = new AbortController();
    const context: AgentExecutionContext = {
      agent_id: task.id,
      base_revision: snapshot.revision,
      base_hash: snapshot.hash,
      snapshot: structuredClone(baseDoc) as Document,
      area: { id: area.id, node_ids: [...area.node_ids], token_ids: [...area.token_ids] },
      allowed_tools: [...task.allowed_tools],
      reservation: {
        reservation_id: reservation.entry.reservation_id,
        amount: reservation.entry.amount ?? 0,
        currency: this.ledger.currency,
      },
      signal: controller.signal,
    };

    let generated: AgentGeneratedDirection;
    try {
      generated = await withTimeout(
        Promise.resolve().then(() => task.generate(context)),
        this.timeoutMs,
        controller,
      );
    } catch (cause) {
      this.ledger.release(reservation.entry.reservation_id);
      const isTimeout =
        controller.signal.aborted ||
        cause instanceof AgentTimeoutError ||
        (cause instanceof Error && cause.name === "AbortError");
      return {
        ...baseOutcome,
        status: "failed",
        error: {
          code: isTimeout ? "TIMEOUT" : "GENERATOR_ERROR",
          message: cause instanceof Error ? cause.message : String(cause),
        },
      };
    }

    if (!generated || !Array.isArray(generated.operations)) {
      this.ledger.release(reservation.entry.reservation_id);
      return {
        ...baseOutcome,
        status: "rejected",
        error: {
          code: "INVALID_AGENT_OUTPUT",
          message: `Agent "${task.id}" returned no operations array.`,
        },
      };
    }

    const validation = validateOperationBatch(
      {
        schema_version: OPERATION_COMMAND_SCHEMA_VERSION,
        document_id: baseDoc.manifest.document_id.value,
        commands: generated.operations,
      },
      { expected_document_id: baseDoc.manifest.document_id.value },
    );
    if (!validation.ok) {
      this.ledger.release(reservation.entry.reservation_id);
      return {
        ...baseOutcome,
        status: "rejected",
        error: {
          code: "OPERATION_VALIDATION_FAILED",
          message: validation.error.message,
          issues: validation.error.issues,
        },
      };
    }
    if (validation.operations.length === 0) {
      this.ledger.release(reservation.entry.reservation_id);
      return {
        ...baseOutcome,
        status: "rejected",
        error: {
          code: "EMPTY_OPERATIONS",
          message: `Agent "${task.id}" produced no operations.`,
        },
      };
    }
    const scopeCheck = checkAgentScope(
      validation.operations,
      area,
      task.allowed_tools,
    );
    if (!scopeCheck.ok) {
      this.ledger.release(reservation.entry.reservation_id);
      return {
        ...baseOutcome,
        status: "rejected",
        error: { code: scopeCheck.code, message: scopeCheck.message },
      };
    }

    const created = await this.board.createBranch({
      id: task.id,
      name: generated.name ?? task.id,
      rationale: generated.rationale ?? `Agent ${task.id} changes in area ${area.id}.`,
      tradeoffs: generated.tradeoffs ?? "None recorded.",
      operations: validation.operations,
    });
    if (!created.ok) {
      this.ledger.release(reservation.entry.reservation_id);
      return {
        ...baseOutcome,
        status: "failed",
        error: { code: created.error.code, message: created.error.message },
      };
    }

    return {
      ...baseOutcome,
      status: "completed",
      operations: created.value.operations.map(cloneOperation),
      branch_id: created.value.id,
    };
  }

  listConflicts(): ResolvedAgentFieldConflict[] {
    return this.conflicts.map((conflict) => ({
      ...cloneConflict(conflict),
      resolution: this.resolutions.get(conflict.id) ?? null,
    }));
  }

  budgetReport(): SharedBudgetReport {
    return this.ledger.report();
  }

  /** Resolve one conflicting field by explicitly choosing one agent's value. */
  resolveConflict(
    conflictId: string,
    choice: { agent_id: string },
  ):
    | { ok: true; conflict_id: string; resolved_agent_id: string }
    | { ok: false; error: { code: string; message: string } } {
    const conflict = this.conflicts.find((candidate) => candidate.id === conflictId);
    if (!conflict) {
      return {
        ok: false,
        error: { code: "CONFLICT_NOT_FOUND", message: `Conflict "${conflictId}" not found.` },
      };
    }
    if (!conflict.agents.includes(choice.agent_id)) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESOLUTION",
          message: `Agent "${choice.agent_id}" is not part of conflict "${conflictId}" (agents: ${conflict.agents.join(", ")}).`,
        },
      };
    }
    this.resolutions.set(conflictId, { agent_id: choice.agent_id });
    return { ok: true, conflict_id: conflictId, resolved_agent_id: choice.agent_id };
  }

  /**
   * Apply all surviving agent operations through ProposalEngine/DocumentStore.
   * Refuses to write while any field conflict is unresolved; the losing agent's
   * operation on a resolved field is dropped instead of overwriting (no last-write-wins).
   */
  async applyResolved(store: DocumentStore, options: ApplyResolvedOptions): Promise<ApplyResolvedOutcome> {
    if (!this.snapshot) {
      return {
        ok: false,
        error: { code: "NO_RUN", message: "Run agents before applying changes." },
      };
    }
    const unresolved = this.conflicts.filter((conflict) => !this.resolutions.has(conflict.id));
    if (unresolved.length > 0) {
      return {
        ok: false,
        error: {
          code: "UNRESOLVED_CONFLICTS",
          message: `Resolve ${unresolved.length} conflicting field(s) before applying: ${unresolved.map((conflict) => conflict.field_key).join(", ")}.`,
          details: { conflict_ids: unresolved.map((conflict) => conflict.id) },
        },
      };
    }
    if (store.getRevision() !== options.expected_revision || options.expected_revision !== this.snapshot.revision) {
      return {
        ok: false,
        error: {
          code: "STALE_CONFLICT",
          message: `Apply expected revision ${options.expected_revision}, but store is at ${store.getRevision()} and snapshot base is ${this.snapshot.revision}.`,
        },
      };
    }
    const storeDoc = store.getDocument();
    const storeHash = await sha256Hex(canonicalJson(storeDoc));
    if (storeHash !== this.snapshot.hash) {
      return {
        ok: false,
        error: {
          code: "STALE_CONFLICT",
          message: "Document content at expected revision differs from the immutable agent snapshot base.",
        },
      };
    }

    const dropKeys = new Map<string, string>();
    for (const conflict of this.conflicts) {
      const resolution = this.resolutions.get(conflict.id);
      if (!resolution) continue;
      for (const origin of conflict.operations) {
        if (origin.agent_id !== resolution.agent_id) {
          dropKeys.set(`${origin.agent_id}:${origin.index}`, conflict.id);
        }
      }
    }

    const combined: Operation[] = [];
    const dropped: ApplyResolvedResult["dropped_operations"] = [];
    for (const task of Array.from(this.agents.values())) {
      task.operations.forEach((op, index) => {
        const conflictId = dropKeys.get(`${task.agent_id}:${index}`);
        if (conflictId) {
          dropped.push({ agent_id: task.agent_id, index, conflict_id: conflictId });
          return;
        }
        combined.push(op);
      });
    }
    if (combined.length === 0) {
      return {
        ok: false,
        error: { code: "NO_OPERATIONS", message: "No operations remain after conflict resolution." },
      };
    }

    const frameIds = (() => {
      const ids = new Set<string>();
      for (const page of storeDoc.manifest.pages) {
        for (const node of page.nodes) {
          if (node.parent_id === null) ids.add(node.id.value);
        }
      }
      return Array.from(ids).sort();
    })();
    const context: TaskContext = {
      brief: "AI12: apply resolved multi-agent changes",
      selectedFrameIds: frameIds,
      selectedTokenIds: [],
      assetIds: [],
      revision: String(options.expected_revision),
      previewSizeEstimate: combined.length * 50,
    };
    const created = this.engine.createProposal(
      storeDoc,
      combined,
      context,
      options.proposal_id,
    );
    if (!created.ok) {
      return {
        ok: false,
        error: { code: created.error.code, message: created.error.message },
      };
    }
    const applied = this.engine.applyProposal(
      store,
      created.value.id,
      options.actor_id ?? "local-owner",
    );
    if (!applied.ok) {
      return {
        ok: false,
        error: { code: applied.error.code, message: applied.error.message },
      };
    }
    return {
      ok: true,
      value: {
        proposal_id: created.value.id,
        revision: applied.value.revision,
        changed_ids: applied.value.changed_ids,
        applied_operation_count: combined.length,
        dropped_operations: dropped,
      },
    };
  }

  /** Expose the underlying exploration board for inspection and approved merge. */
  getBoard(): ExplorationBoard {
    return this.board;
  }
}

export const MULTI_AGENT_TOOLS = ALL_TOOLS;
