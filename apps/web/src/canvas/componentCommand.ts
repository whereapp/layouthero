import {
  createId,
  parseId,
  validateComponentDefinition,
  validateOverrideEntry,
  validateVariantSelection,
  type Component,
  type ComponentVariant,
  type Document,
  type Geometry,
  type Id,
  type Node,
  type Operation,
  type VariantAxis,
} from "@layouthero/core";
import type { ComponentPatch } from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";

export type ComponentCommandResult =
  | { ok: true; batch: CanvasBatch; componentId?: string; instanceId?: string }
  | { ok: false; message: string };

function batch(document: Document, operations: Operation[]): CanvasBatch {
  return { expected_revision: document.manifest.revision, operations };
}

function cloneSubtreeForComponent(
  pageNodes: readonly Node[],
  rootNode: Node,
  idPrefix: string,
): { rootId: Id; nodes: Node[] } {
  const byId = new Map(pageNodes.map((n) => [n.id.value, n]));
  const idMap = new Map<string, Id>();
  const collected: Node[] = [];
  const queue: Node[] = [rootNode];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    collected.push(cur);
    idMap.set(cur.id.value, parseId(`${idPrefix}-${cur.id.value}`.slice(0, 128)));
    for (const cid of cur.children) {
      const child = byId.get(cid.value);
      if (child) queue.push(child);
    }
  }
  const tplNodes: Node[] = collected.map((n, index) => {
    const cloned = JSON.parse(JSON.stringify(n)) as Node;
    cloned.id = idMap.get(n.id.value)!;
    cloned.parent_id = index === 0 ? null : (n.parent_id ? (idMap.get(n.parent_id.value) ?? null) : null);
    cloned.children = n.children
      .map((cid) => idMap.get(cid.value))
      .filter((cid): cid is Id => cid !== undefined);
    cloned.component_ref = null;
    cloned.overrides = {};
    delete cloned.variant;
    if (index === 0) {
      cloned.geometry = { ...cloned.geometry, x: 0, y: 0 };
    }
    return cloned;
  });
  return { rootId: idMap.get(rootNode.id.value)!, nodes: tplNodes };
}

export function createComponentFromNodeCommand(input: {
  document: Document;
  pageId: string;
  sourceNodeId: string;
  name: string;
  group?: string | null;
  overridesWhitelist?: string[];
  variantAxes?: VariantAxis[] | null;
  variants?: ComponentVariant[] | null;
}): ComponentCommandResult {
  const page = input.document.manifest.pages.find((p) => p.id.value === input.pageId);
  const sourceNode = page?.nodes.find((n) => n.id.value === input.sourceNodeId);
  if (!page || !sourceNode) {
    return { ok: false, message: `Nie znaleziono warstwy źródłowej ${input.sourceNodeId}.` };
  }
  if (sourceNode.kind === "instance") {
    return { ok: false, message: "Nie można utworzyć komponentu bezpośrednio z instancji." };
  }
  const compName = input.name.trim();
  if (compName.length === 0) {
    return { ok: false, message: "Nazwa komponentu nie może być pusta." };
  }
  const compId = createId();
  const shortPrefix = `tpl-${compId.value.slice(0, 8)}`;
  const { rootId, nodes } = cloneSubtreeForComponent(page.nodes, sourceNode, shortPrefix);

  const defaultWhitelist =
    input.overridesWhitelist && input.overridesWhitelist.length > 0
      ? input.overridesWhitelist
      : buildDefaultWhitelist(nodes, rootId);

  const component: Component = {
    id: compId,
    name: compName,
    root_node_id: rootId,
    nodes,
    overrides_whitelist: defaultWhitelist,
    ...(input.group && input.group.trim().length > 0 ? { group: input.group.trim() } : {}),
    ...(input.variantAxes && input.variantAxes.length > 0 ? { variant_axes: input.variantAxes } : {}),
    ...(input.variants && input.variants.length > 0 ? { variants: input.variants } : {}),
  };

  const valid = validateComponentDefinition(component, input.document.tokens);
  if (!valid.ok) {
    return { ok: false, message: valid.message };
  }

  return {
    ok: true,
    componentId: compId.value,
    batch: batch(input.document, [{ kind: "CreateComponent", component }]),
  };
}

function buildDefaultWhitelist(nodes: readonly Node[], rootId: Id): string[] {
  const keys = ["paint", "token_bindings.fill", "visible"];
  for (const n of nodes) {
    if (n.kind === "text") {
      if (n.id.value === rootId.value) {
        keys.push("text.characters", "token_bindings.typography");
      } else {
        keys.push(`${n.id.value}.text.characters`, `${n.id.value}.paint`, `${n.id.value}.token_bindings.fill`);
      }
    } else if (n.id.value !== rootId.value) {
      keys.push(`${n.id.value}.paint`, `${n.id.value}.token_bindings.fill`);
    }
  }
  return Array.from(new Set(keys));
}

export function updateComponentCommand(input: {
  document: Document;
  id: string;
  patch: ComponentPatch;
}): ComponentCommandResult {
  const existing = input.document.components.find((c) => c.id.value === input.id);
  if (!existing) {
    return { ok: false, message: `Nie znaleziono komponentu ${input.id}.` };
  }
  const candidate: Component = JSON.parse(JSON.stringify(existing)) as Component;
  if (input.patch.name !== undefined) candidate.name = input.patch.name.trim();
  if (input.patch.group !== undefined) {
    if (input.patch.group === null || input.patch.group.trim().length === 0) {
      delete candidate.group;
    } else {
      candidate.group = input.patch.group.trim();
    }
  }
  if (input.patch.overrides_whitelist !== undefined) {
    candidate.overrides_whitelist = input.patch.overrides_whitelist;
  }
  if (input.patch.variant_axes !== undefined) {
    if (input.patch.variant_axes === null) {
      delete candidate.variant_axes;
    } else {
      candidate.variant_axes = input.patch.variant_axes;
    }
  }
  if (input.patch.variants !== undefined) {
    if (input.patch.variants === null) {
      delete candidate.variants;
    } else {
      candidate.variants = input.patch.variants;
    }
  }
  const valid = validateComponentDefinition(candidate, input.document.tokens);
  if (!valid.ok) {
    return { ok: false, message: valid.message };
  }
  return {
    ok: true,
    componentId: existing.id.value,
    batch: batch(input.document, [
      { kind: "UpdateComponent", id: { value: existing.id.value }, patch: input.patch },
    ]),
  };
}

export function createInstanceCommand(input: {
  document: Document;
  pageId: string;
  componentId: string;
  parentId?: string | null;
  name?: string;
  geometry?: Geometry;
  variant?: Record<string, string>;
  overrides?: Record<string, unknown>;
}): ComponentCommandResult {
  const comp = input.document.components.find((c) => c.id.value === input.componentId);
  if (!comp) {
    return { ok: false, message: `Nie znaleziono komponentu ${input.componentId}.` };
  }
  const variantRes = validateVariantSelection(comp, input.variant ?? {});
  if (!variantRes.ok) {
    return { ok: false, message: variantRes.error };
  }
  for (const [k, v] of Object.entries(input.overrides ?? {})) {
    const ov = validateOverrideEntry(comp, k, v, input.document.tokens);
    if (!ov.ok) return { ok: false, message: ov.error };
  }
  const instId = createId();
  return {
    ok: true,
    componentId: comp.id.value,
    instanceId: instId.value,
    batch: batch(input.document, [
      {
        kind: "CreateInstance",
        id: instId,
        component_id: { value: comp.id.value },
        page_id: { value: input.pageId },
        ...(input.parentId ? { parent_id: { value: input.parentId } } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.geometry ? { geometry: input.geometry } : {}),
        ...(Object.keys(variantRes.value).length > 0 ? { variant: variantRes.value } : {}),
        ...(input.overrides && Object.keys(input.overrides).length > 0
          ? { overrides: input.overrides }
          : {}),
      },
    ]),
  };
}

export function setInstanceVariantCommand(input: {
  document: Document;
  pageId: string;
  instanceId: string;
  variant: Record<string, string>;
}): ComponentCommandResult {
  const page = input.document.manifest.pages.find((p) => p.id.value === input.pageId);
  const inst = page?.nodes.find((n) => n.id.value === input.instanceId);
  if (!inst || inst.kind !== "instance") {
    return { ok: false, message: `Nie znaleziono instancji ${input.instanceId}.` };
  }
  if (!inst.component_ref) {
    return { ok: false, message: `Instancja ${inst.name} nie ma źródła (missing_source).` };
  }
  const comp = input.document.components.find((c) => c.id.value === inst.component_ref!.value);
  if (!comp) {
    return {
      ok: false,
      message: `Brak komponentu źródłowego ${inst.component_ref.value} (missing_source).`,
    };
  }
  const merged = { ...(inst.variant ?? {}), ...input.variant };
  const valid = validateVariantSelection(comp, merged);
  if (!valid.ok) {
    return { ok: false, message: valid.error };
  }
  return {
    ok: true,
    instanceId: inst.id.value,
    componentId: comp.id.value,
    batch: batch(input.document, [
      { kind: "SetInstanceVariant", instance_id: { value: inst.id.value }, variant: valid.value },
    ]),
  };
}

export function setInstanceOverrideCommand(input: {
  document: Document;
  pageId: string;
  instanceId: string;
  key: string;
  value: unknown;
}): ComponentCommandResult {
  const page = input.document.manifest.pages.find((p) => p.id.value === input.pageId);
  const inst = page?.nodes.find((n) => n.id.value === input.instanceId);
  if (!inst || inst.kind !== "instance") {
    return { ok: false, message: `Nie znaleziono instancji ${input.instanceId}.` };
  }
  if (!inst.component_ref) {
    return { ok: false, message: `Instancja ${inst.name} nie ma źródła (missing_source).` };
  }
  const comp = input.document.components.find((c) => c.id.value === inst.component_ref!.value);
  if (!comp) {
    return {
      ok: false,
      message: `Brak komponentu źródłowego ${inst.component_ref.value} (missing_source).`,
    };
  }
  const valid = validateOverrideEntry(comp, input.key, input.value, input.document.tokens);
  if (!valid.ok) {
    return { ok: false, message: valid.error };
  }
  return {
    ok: true,
    instanceId: inst.id.value,
    componentId: comp.id.value,
    batch: batch(input.document, [
      {
        kind: "SetOverride",
        instance_id: { value: inst.id.value },
        key: input.key,
        value: input.value,
      },
    ]),
  };
}

export function resetInstanceOverrideCommand(input: {
  document: Document;
  instanceId: string;
  key?: string | null;
}): ComponentCommandResult {
  return {
    ok: true,
    instanceId: input.instanceId,
    batch: batch(input.document, [
      {
        kind: "ResetOverride",
        instance_id: { value: input.instanceId },
        ...(input.key ? { key: input.key } : {}),
      },
    ]),
  };
}

export function detachInstanceCommand(input: {
  document: Document;
  instanceId: string;
}): ComponentCommandResult {
  return {
    ok: true,
    instanceId: input.instanceId,
    batch: batch(input.document, [
      { kind: "DetachInstance", instance_id: { value: input.instanceId } },
    ]),
  };
}
