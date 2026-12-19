// Proposal dependency graph and selection — AI07.
// Connects token, component and instance creation into a selection graph.
// Unchecking a prerequisite makes dependent operations unavailable while
// independent operations stay approvable. Cycles and missing IDs block the
// whole selected set before any proposal/apply.

import type { Document, Operation, TokenBindings } from "@layouthero/core";

export type DependencyObjectKind = "token" | "component" | "instance" | "node" | "page";

export interface ExistingIds {
  tokenIds?: string[];
  componentIds?: string[];
  instanceIds?: string[];
  nodeIds?: string[];
  pageIds?: string[];
}

export interface NormalizedExistingIds {
  tokenIds: string[];
  componentIds: string[];
  instanceIds: string[];
  nodeIds: string[];
  pageIds: string[];
}

export interface DependencyRequirement {
  kind: DependencyObjectKind;
  id: string;
  /** Graph node id that satisfies the requirement inside this batch. */
  node_id?: string;
  /** True when satisfied by an existing document ID outside the batch. */
  existing: boolean;
}

export interface ProposalGraphNode {
  id: string;
  index: number;
  kind: Operation["kind"];
  target_id: string;
  label: string;
  creates: { kind: DependencyObjectKind; id: string } | null;
  requires: DependencyRequirement[];
  depends_on: string[];
}

export interface ProposalGraphEdge {
  from: string;
  to: string;
  relation: "requires";
  object_kind: DependencyObjectKind;
  object_id: string;
}

export interface ProposalDependencyGraph {
  schema: "layouthero.proposal-dependency-graph.v1";
  nodes: ProposalGraphNode[];
  edges: ProposalGraphEdge[];
}

export interface MissingDependency {
  node_id: string;
  index: number;
  kind: DependencyObjectKind;
  missing_id: string;
}

export type DependencyGraphErrorCode =
  | "EMPTY_OPERATIONS"
  | "DUPLICATE_CREATE"
  | "MISSING_DEPENDENCY"
  | "CYCLE_DETECTED";

export type BuildDependencyGraphResult =
  | { ok: true; graph: ProposalDependencyGraph }
  | {
      ok: false;
      error: {
        code: DependencyGraphErrorCode;
        message: string;
        cycle?: string[];
        missing?: MissingDependency[];
      };
    };

const TOKEN_BINDING_PROPS = ["fill", "typography", "gap", "padding", "radius"] as const;

function tokenIdsFromBindings(bindings: TokenBindings | null | undefined): string[] {
  if (!bindings) return [];
  const ids: string[] = [];
  for (const prop of TOKEN_BINDING_PROPS) {
    const id = bindings[prop];
    if (id && typeof id.value === "string") ids.push(id.value);
  }
  return ids;
}

/** Collect all IDs that already exist in a document (used for dependency satisfaction). */
export function collectExistingIds(document: Document): NormalizedExistingIds {
  const tokenIds = document.tokens.map((token) => token.id.value);
  const componentIds = document.components.map((component) => component.id.value);
  const nodeIds = new Set<string>();
  const instanceIds = new Set<string>();
  const pageIds: string[] = [];

  for (const page of document.manifest.pages) {
    pageIds.push(page.id.value);
    for (const node of page.nodes) {
      nodeIds.add(node.id.value);
      if (node.kind === "instance" || node.component_ref) instanceIds.add(node.id.value);
    }
  }
  for (const component of document.components) {
    nodeIds.add(component.root_node_id.value);
    for (const node of component.nodes) nodeIds.add(node.id.value);
  }
  return {
    tokenIds,
    componentIds,
    instanceIds: Array.from(instanceIds),
    nodeIds: Array.from(nodeIds),
    pageIds,
  };
}

function normalizeExisting(existing: ExistingIds | undefined): NormalizedExistingIds {
  return {
    tokenIds: existing?.tokenIds ?? [],
    componentIds: existing?.componentIds ?? [],
    instanceIds: existing?.instanceIds ?? [],
    nodeIds: existing?.nodeIds ?? [],
    pageIds: existing?.pageIds ?? [],
  };
}

function existsInExisting(existing: NormalizedExistingIds, kind: DependencyObjectKind, id: string): boolean {
  switch (kind) {
    case "token":
      return existing.tokenIds.includes(id);
    case "component":
      return existing.componentIds.includes(id);
    case "instance":
      return existing.instanceIds.includes(id);
    case "node":
      return existing.nodeIds.includes(id);
    case "page":
      return existing.pageIds.includes(id);
  }
}

interface OperationDescriptor {
  nodeId: string;
  index: number;
  kind: Operation["kind"];
  targetId: string;
  creates: { kind: DependencyObjectKind; id: string } | null;
  /** References required by this operation (kind + id). */
  references: Array<{ kind: DependencyObjectKind; id: string }>;
  /** Objects this operation targets directly (used as in-batch dependencies). */
  targets: Array<{ kind: DependencyObjectKind; id: string }>;
  label: string;
}

function describeOperation(op: Operation, index: number): OperationDescriptor {
  const nodeId = `cmd-${index}`;
  const references: Array<{ kind: DependencyObjectKind; id: string }> = [];
  const targets: Array<{ kind: DependencyObjectKind; id: string }> = [];
  let creates: { kind: DependencyObjectKind; id: string } | null = null;
  let targetId = "";
  let label: string = op.kind;

  const addRef = (kind: DependencyObjectKind, id: string | null | undefined): void => {
    if (id) references.push({ kind, id });
  };
  const addTarget = (kind: DependencyObjectKind, id: string): void => {
    targets.push({ kind, id });
  };

  switch (op.kind) {
    case "CreateToken":
      creates = { kind: "token", id: op.token.id.value };
      targetId = op.token.id.value;
      label = `CreateToken ${op.token.name}`;
      addRef("token", op.token.alias?.value);
      break;
    case "UpdateToken":
      targetId = op.id.value;
      addTarget("token", op.id.value);
      label = `UpdateToken ${op.id.value}`;
      addRef("token", op.patch.alias?.value);
      break;
    case "DeleteToken":
      targetId = op.id.value;
      addTarget("token", op.id.value);
      label = `DeleteToken ${op.id.value}`;
      break;
    case "CreateComponent":
      creates = { kind: "component", id: op.component.id.value };
      targetId = op.component.id.value;
      label = `CreateComponent ${op.component.name}`;
      for (const node of op.component.nodes) {
        for (const tokenId of tokenIdsFromBindings(node.token_bindings)) addRef("token", tokenId);
        addRef("component", node.component_ref?.value);
      }
      break;
    case "UpdateComponent":
      targetId = op.id.value;
      addTarget("component", op.id.value);
      label = `UpdateComponent ${op.id.value}`;
      break;
    case "DeleteComponent":
      targetId = op.id.value;
      addTarget("component", op.id.value);
      label = `DeleteComponent ${op.id.value}`;
      break;
    case "CreateInstance":
      creates = { kind: "instance", id: op.id.value };
      targetId = op.id.value;
      label = `CreateInstance ${op.name ?? op.id.value}`;
      addRef("component", op.component_id.value);
      addRef("node", op.parent_id?.value);
      addRef("page", op.page_id?.value);
      break;
    case "SetOverride":
    case "ResetOverride":
    case "SetInstanceVariant":
    case "DetachInstance":
      targetId = op.instance_id.value;
      addTarget("instance", op.instance_id.value);
      label = `${op.kind} ${op.instance_id.value}`;
      break;
    case "SwapInstance":
      targetId = op.instance_id.value;
      addTarget("instance", op.instance_id.value);
      addRef("component", op.target_component_id.value);
      label = `SwapInstance ${op.instance_id.value}`;
      break;
    case "CreateNode":
      creates = { kind: "node", id: op.node.id.value };
      targetId = op.node.id.value;
      label = `CreateNode ${op.node.name}`;
      addRef("node", op.node.parent_id?.value);
      addRef("component", op.node.component_ref?.value);
      for (const tokenId of tokenIdsFromBindings(op.node.token_bindings)) addRef("token", tokenId);
      break;
    case "UpdateNode":
      targetId = op.id.value;
      addTarget("node", op.id.value);
      label = `UpdateNode ${op.id.value}`;
      addRef("component", op.patch.component_ref?.value);
      for (const tokenId of tokenIdsFromBindings(op.patch.token_bindings ?? undefined)) {
        addRef("token", tokenId);
      }
      break;
    case "MoveNode":
      targetId = op.id.value;
      addTarget("node", op.id.value);
      label = `MoveNode ${op.id.value}`;
      addRef("node", op.parent_id?.value);
      break;
    case "DeleteNode":
    case "SetLayout":
    case "SetStyle":
      targetId = op.id.value;
      addTarget("node", op.id.value);
      label = `${op.kind} ${op.id.value}`;
      break;
    case "BindToken":
      targetId = op.node_id.value;
      addTarget("node", op.node_id.value);
      addRef("token", op.token_id?.value);
      label = `BindToken ${op.node_id.value}.${op.property}`;
      break;
    case "CreatePage":
      creates = { kind: "page", id: op.id.value };
      targetId = op.id.value;
      label = `CreatePage ${op.name}`;
      break;
    case "RenamePage":
      targetId = op.id.value;
      addTarget("page", op.id.value);
      label = `RenamePage ${op.id.value}`;
      break;
    case "SetArtworkTheme":
      targetId = "document";
      label = `SetArtworkTheme ${op.theme}`;
      break;
  }

  return { nodeId, index, kind: op.kind, targetId, creates, references, targets, label };
}

function uniqueRequirements(requirements: DependencyRequirement[]): DependencyRequirement[] {
  const seen = new Set<string>();
  const out: DependencyRequirement[] = [];
  for (const requirement of requirements) {
    const key = `${requirement.kind}:${requirement.id}:${requirement.node_id ?? ""}:${requirement.existing}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(requirement);
  }
  return out;
}

function detectCycle(nodes: ProposalGraphNode[]): string[] | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const state = new Map<string, 0 | 1 | 2>();
  const path: string[] = [];

  const visit = (nodeId: string): string[] | null => {
    const currentState = state.get(nodeId) ?? 0;
    if (currentState === 1) {
      const cycleStart = path.indexOf(nodeId);
      return [...path.slice(cycleStart), nodeId];
    }
    if (currentState === 2) return null;
    state.set(nodeId, 1);
    path.push(nodeId);
    const node = byId.get(nodeId);
    for (const dependencyId of node?.depends_on ?? []) {
      const cycle = visit(dependencyId);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(nodeId, 2);
    return null;
  };

  for (const node of nodes) {
    const cycle = visit(node.id);
    if (cycle) return cycle;
  }
  return null;
}

/**
 * Build the dependency graph of an operation batch. Missing IDs and cycles
 * reject the whole batch before any selection or apply.
 */
export function buildProposalDependencyGraph(
  operations: Operation[],
  existingIds?: ExistingIds,
): BuildDependencyGraphResult {
  if (operations.length === 0) {
    return {
      ok: false,
      error: { code: "EMPTY_OPERATIONS", message: "Dependency graph requires at least one operation." },
    };
  }
  const existing = normalizeExisting(existingIds);
  const descriptors = operations.map((op, index) => describeOperation(op, index));

  const producerByObject = new Map<string, string>();
  const targetsByObject = new Map<string, string[]>();
  const keyOf = (kind: DependencyObjectKind, id: string): string => `${kind}:${id}`;

  for (const descriptor of descriptors) {
    if (descriptor.creates) {
      const key = keyOf(descriptor.creates.kind, descriptor.creates.id);
      const existingProducer = producerByObject.get(key);
      if (existingProducer) {
        return {
          ok: false,
          error: {
            code: "DUPLICATE_CREATE",
            message: `Object ${descriptor.creates.kind} "${descriptor.creates.id}" is created more than once (${existingProducer}, ${descriptor.nodeId}).`,
          },
        };
      }
      producerByObject.set(key, descriptor.nodeId);
    }
    for (const target of descriptor.targets) {
      const key = keyOf(target.kind, target.id);
      const list = targetsByObject.get(key) ?? [];
      list.push(descriptor.nodeId);
      targetsByObject.set(key, list);
    }
  }

  const missing: MissingDependency[] = [];
  const nodes: ProposalGraphNode[] = [];
  const edges: ProposalGraphEdge[] = [];

  for (const descriptor of descriptors) {
    const requirements: DependencyRequirement[] = [];
    // A target must exist or be created inside the batch.
    const targetChecks = [...descriptor.targets, ...descriptor.references];
    for (const reference of targetChecks) {
      const key = keyOf(reference.kind, reference.id);
      const producer = producerByObject.get(key);
      if (producer) {
        requirements.push({ kind: reference.kind, id: reference.id, node_id: producer, existing: false });
        continue;
      }
      const inBatchTargets = (targetsByObject.get(key) ?? []).filter((id) => id !== descriptor.nodeId);
      if (inBatchTargets.length > 0) {
        for (const nodeId of inBatchTargets) {
          requirements.push({ kind: reference.kind, id: reference.id, node_id: nodeId, existing: false });
        }
        continue;
      }
      if (existsInExisting(existing, reference.kind, reference.id)) {
        requirements.push({ kind: reference.kind, id: reference.id, existing: true });
        continue;
      }
      missing.push({
        node_id: descriptor.nodeId,
        index: descriptor.index,
        kind: reference.kind,
        missing_id: reference.id,
      });
    }

    const unique = uniqueRequirements(requirements);
    const dependsOn = Array.from(
      new Set(unique.filter((req) => req.node_id !== undefined).map((req) => req.node_id as string)),
    );
    nodes.push({
      id: descriptor.nodeId,
      index: descriptor.index,
      kind: descriptor.kind,
      target_id: descriptor.targetId,
      label: descriptor.label,
      creates: descriptor.creates,
      requires: unique,
      depends_on: dependsOn,
    });
    for (const requirement of unique) {
      if (requirement.node_id === undefined) continue;
      edges.push({
        from: descriptor.nodeId,
        to: requirement.node_id,
        relation: "requires",
        object_kind: requirement.kind,
        object_id: requirement.id,
      });
    }
  }

  if (missing.length > 0) {
    return {
      ok: false,
      error: {
        code: "MISSING_DEPENDENCY",
        message: `Missing dependency: ${missing.map((m) => `${m.kind} "${m.missing_id}" required by ${m.node_id}`).join("; ")}.`,
        missing,
      },
    };
  }

  const cycle = detectCycle(nodes);
  if (cycle) {
    return {
      ok: false,
      error: {
        code: "CYCLE_DETECTED",
        message: `Dependency cycle detected: ${cycle.join(" -> ")}.`,
        cycle,
      },
    };
  }

  return {
    ok: true,
    graph: {
      schema: "layouthero.proposal-dependency-graph.v1",
      nodes,
      edges,
    },
  };
}

export interface UnavailableOperation {
  node_id: string;
  index: number;
  kind: Operation["kind"];
  target_id: string;
  reason: "DEPENDS_ON_UNSELECTED";
  blocked_by: Array<{
    node_id: string;
    index: number;
    kind: Operation["kind"];
    target_id: string;
  }>;
}

export interface SelectionEvaluation {
  schema: "layouthero.proposal-selection.v1";
  selected: string[];
  available: string[];
  unavailable: UnavailableOperation[];
  unselected: string[];
  operations: Operation[];
  operation_node_ids: string[];
  can_approve: boolean;
}

/**
 * Evaluate a selection of graph nodes. A selected node is available only when
 * every transitive dependency is also selected and available.
 */
export function evaluateProposalSelection(
  graph: ProposalDependencyGraph,
  operations: Operation[],
  selectedNodeIds: string[],
): SelectionEvaluation {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const validIds = new Set(nodeById.keys());
  const selected = Array.from(new Set(selectedNodeIds.filter((id) => validIds.has(id))));
  const selectedSet = new Set(selected);
  const unselected = graph.nodes.map((node) => node.id).filter((id) => !selectedSet.has(id));

  const availableCache = new Map<string, boolean>();
  const isAvailable = (nodeId: string): boolean => {
    const cached = availableCache.get(nodeId);
    if (cached !== undefined) return cached;
    if (!selectedSet.has(nodeId)) {
      availableCache.set(nodeId, false);
      return false;
    }
    const node = nodeById.get(nodeId);
    if (!node) {
      availableCache.set(nodeId, false);
      return false;
    }
    // Guard against cycles (a validated graph has none, but stay safe).
    availableCache.set(nodeId, false);
    const ok = node.depends_on.every((dependencyId) => isAvailable(dependencyId));
    availableCache.set(nodeId, ok);
    return ok;
  };

  const available: string[] = [];
  const unavailable: UnavailableOperation[] = [];
  for (const node of graph.nodes) {
    if (!selectedSet.has(node.id)) continue;
    if (isAvailable(node.id)) {
      available.push(node.id);
      continue;
    }
    const blockedBy = node.depends_on
      .filter((dependencyId) => !isAvailable(dependencyId))
      .map((dependencyId) => {
        const dependency = nodeById.get(dependencyId)!;
        return {
          node_id: dependency.id,
          index: dependency.index,
          kind: dependency.kind,
          target_id: dependency.target_id,
        };
      });
    unavailable.push({
      node_id: node.id,
      index: node.index,
      kind: node.kind,
      target_id: node.target_id,
      reason: "DEPENDS_ON_UNSELECTED",
      blocked_by: blockedBy,
    });
  }

  const availableSet = new Set(available);
  const orderedAvailableNodes = graph.nodes
    .filter((node) => availableSet.has(node.id))
    .sort((a, b) => a.index - b.index);
  const selectedOperations = orderedAvailableNodes.map((node) => operations[node.index]);
  const operationNodeIds = orderedAvailableNodes.map((node) => node.id);

  return {
    schema: "layouthero.proposal-selection.v1",
    selected,
    available,
    unavailable,
    unselected,
    operations: selectedOperations.filter((op): op is Operation => op !== undefined),
    operation_node_ids: operationNodeIds,
    can_approve: orderedAvailableNodes.length > 0,
  };
}
