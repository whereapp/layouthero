// Isolated render diff — M3-05.
// Compares base vs proposed document without mutating either.
// Dependency-aware: reports affected instance ids and dependency counts.
import type {
  Document,
  Id,
  PreviewDiff,
} from "@layouthero/core";
import { canonicalJson, affectedInstanceIds, componentUsage } from "@layouthero/core";
import type { ProposalDiff } from "./types";

function collectNodesMap(doc: Document): Map<string, NonNullable<Document["manifest"]["pages"][number]["nodes"][number]>> {
  const map = new Map<string, NonNullable<Document["manifest"]["pages"][number]["nodes"][number]>>();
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

export function computeProposalDiff(base: Document, proposed: Document): ProposalDiff {
  const baseMap = collectNodesMap(base);
  const nextMap = collectNodesMap(proposed);
  const added_ids: Id[] = [];
  const removed_ids: Id[] = [];
  const modified_ids: Id[] = [];

  for (const [idStr, nextNode] of nextMap.entries()) {
    const baseNode = baseMap.get(idStr);
    if (!baseNode) {
      added_ids.push(nextNode.id);
    } else if (canonicalJson(baseNode) !== canonicalJson(nextNode)) {
      modified_ids.push(nextNode.id);
    }
  }
  for (const [idStr, baseNode] of baseMap.entries()) {
    if (!nextMap.has(idStr)) {
      removed_ids.push(baseNode.id);
    }
  }

  const baseTokens = new Map(base.tokens.map((t) => [t.id.value, t]));
  const nextTokens = new Map(proposed.tokens.map((t) => [t.id.value, t]));
  for (const [idStr, nextTok] of nextTokens.entries()) {
    const baseTok = baseTokens.get(idStr);
    if (!baseTok) {
      added_ids.push(nextTok.id);
    } else if (canonicalJson(baseTok) !== canonicalJson(nextTok)) {
      modified_ids.push(nextTok.id);
    }
  }
  for (const [idStr, baseTok] of baseTokens.entries()) {
    if (!nextTokens.has(idStr)) {
      removed_ids.push(baseTok.id);
    }
  }

  if ((base.manifest.artwork_theme ?? "light") !== (proposed.manifest.artwork_theme ?? "light")) {
    modified_ids.push(proposed.manifest.document_id);
  }

  const baseComps = new Map(base.components.map((c) => [c.id.value, c]));
  const nextComps = new Map(proposed.components.map((c) => [c.id.value, c]));
  for (const [idStr, nextComp] of nextComps.entries()) {
    const baseComp = baseComps.get(idStr);
    if (!baseComp) {
      added_ids.push(nextComp.id);
    } else if (canonicalJson(baseComp) !== canonicalJson(nextComp)) {
      modified_ids.push(nextComp.id);
    }
  }
  for (const [idStr, baseComp] of baseComps.entries()) {
    if (!nextComps.has(idStr)) {
      removed_ids.push(baseComp.id);
    }
  }

  const affected_instance_ids = affectedInstanceIds(base, proposed);
  const dependency_counts: Record<string, number> = {};
  if (
    affected_instance_ids.length > 0 ||
    canonicalJson(base.components) !== canonicalJson(proposed.components)
  ) {
    for (const comp of proposed.components) {
      const usage = componentUsage(proposed, comp.id);
      if (usage.instance_ids.length > 0) {
        dependency_counts[comp.id.value] = usage.instance_ids.length;
      }
    }
  }

  const diff: PreviewDiff = {
    added_ids,
    removed_ids,
    modified_ids,
    ...(affected_instance_ids.length > 0 ? { affected_instance_ids } : {}),
    ...(Object.keys(dependency_counts).length > 0 ? { dependency_counts } : {}),
  };

  return {
    added_ids: diff.added_ids,
    removed_ids: diff.removed_ids,
    modified_ids: diff.modified_ids,
    ...(diff.affected_instance_ids ? { affected_instance_ids: diff.affected_instance_ids } : {}),
    ...(diff.dependency_counts ? { dependency_counts: diff.dependency_counts } : {}),
  };
}
