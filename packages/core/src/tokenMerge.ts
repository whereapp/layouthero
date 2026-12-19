// Token collection merge planning (DS04): distinguishes ID identity from name
// uniqueness, reports conflicts and returns validated CreateToken operations.
// Pure planning: no mutation happens until the caller applies the operations
// through the document command/transaction API.

import type { Id, Operation, Token } from "./index";

export type TokenMergeConflictType = "same_id_different_content" | "same_name_different_id";

export interface TokenMergeConflict {
  type: TokenMergeConflictType;
  base_id: Id;
  incoming_id: Id;
  base_name: string;
  incoming_name: string;
  differences: string[];
  message: string;
}

export type TokenMergeEntryKind =
  | "identical_by_id"
  | "add"
  | "renamed_by_name_conflict"
  | "id_conflict"
  | "duplicate_incoming_id";

export interface TokenMergeEntry {
  kind: TokenMergeEntryKind;
  incoming_id: Id;
  incoming_name: string;
  base_id: Id | null;
  base_name: string | null;
  final_id: Id | null;
  final_name: string | null;
  action: "none" | "create" | "blocked";
  conflict: TokenMergeConflict | null;
}

export interface TokenMergeIdMapEntry {
  incoming_id: Id;
  final_id: Id;
  incoming_name: string;
  final_name: string;
  outcome: TokenMergeEntryKind;
}

export interface TokenMergePlan {
  base_document_id: Id | null;
  incoming_label: string;
  entries: TokenMergeEntry[];
  conflicts: TokenMergeConflict[];
  id_map: TokenMergeIdMapEntry[];
  operations: Operation[];
  has_blocking_conflicts: boolean;
}

export interface TokenMergePlanOptions {
  base_tokens: readonly Token[];
  incoming_tokens: readonly Token[];
  base_document_id?: Id | null;
  /** Used as the rename suffix when a name collision is resolved: `<name>-<incoming_label>`. */
  incoming_label?: string;
  /** Override the rename suffix explicitly instead of using `-<incoming_label>`. */
  suffix?: string;
}

function stableCanonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableCanonical(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableCanonical(obj[key])}`).join(",")}}`;
}

function normalizeNullish(value: unknown): unknown {
  return value === undefined ? null : value;
}

function tokenDefinition(token: Token): Record<string, unknown> {
  return {
    kind: token.kind,
    value: normalizeNullish(token.value),
    alias: token.alias,
    modes: normalizeNullish(token.modes),
    tier: normalizeNullish(token.tier),
    extensions: normalizeNullish(token.extensions),
  };
}

function definitionDifferences(base: Token, incoming: Token): string[] {
  const a = tokenDefinition(base);
  const b = tokenDefinition(incoming);
  const differences: string[] = [];
  for (const field of ["kind", "value", "alias", "modes", "tier", "extensions"] as const) {
    if (stableCanonical(a[field]) !== stableCanonical(b[field])) {
      differences.push(field);
    }
  }
  return differences;
}

function sanitizeSuffix(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : "incoming";
}

function uniqueName(candidate: string, taken: Set<string>): string {
  if (!taken.has(candidate)) return candidate;
  let index = 2;
  while (taken.has(`${candidate}-${index}`)) index += 1;
  return `${candidate}-${index}`;
}

/**
 * Plan a merge of two token collections.
 *
 * - Same ID + identical definition => no-op (`identical_by_id`).
 * - Same ID + different definition => conflict (`same_id_different_content`), blocked.
 * - Different ID + same name => conflict (`same_name_different_id`) resolved by renaming
 *   the incoming token so the base name and its references stay intact.
 * - Different ID + different name => added unchanged.
 */
export function planTokenMerge(options: TokenMergePlanOptions): TokenMergePlan {
  const incomingLabel = options.incoming_label ?? "incoming";
  const suffix =
    options.suffix !== undefined
      ? options.suffix.startsWith("-")
        ? options.suffix
        : `-${options.suffix}`
      : `-${sanitizeSuffix(incomingLabel)}`;

  const baseById = new Map(options.base_tokens.map((token) => [token.id.value, token]));
  const baseByName = new Map(options.base_tokens.map((token) => [token.name, token]));
  const takenNames = new Set(options.base_tokens.map((token) => token.name));
  const seenIncomingIds = new Set<string>();

  const entries: TokenMergeEntry[] = [];
  const conflicts: TokenMergeConflict[] = [];
  const idMap: TokenMergeIdMapEntry[] = [];
  const operations: Operation[] = [];
  let hasBlockingConflicts = false;

  for (const incoming of options.incoming_tokens) {
    if (seenIncomingIds.has(incoming.id.value)) {
      const conflict: TokenMergeConflict = {
        type: "same_id_different_content",
        base_id: incoming.id,
        incoming_id: incoming.id,
        base_name: incoming.name,
        incoming_name: incoming.name,
        differences: ["duplicate_incoming_id"],
        message: `incoming collection contains duplicate token id '${incoming.id.value}'`,
      };
      entries.push({
        kind: "duplicate_incoming_id",
        incoming_id: incoming.id,
        incoming_name: incoming.name,
        base_id: null,
        base_name: null,
        final_id: null,
        final_name: null,
        action: "blocked",
        conflict,
      });
      conflicts.push(conflict);
      hasBlockingConflicts = true;
      idMap.push({
        incoming_id: incoming.id,
        final_id: incoming.id,
        incoming_name: incoming.name,
        final_name: incoming.name,
        outcome: "duplicate_incoming_id",
      });
      continue;
    }
    seenIncomingIds.add(incoming.id.value);

    const byId = baseById.get(incoming.id.value);
    if (byId) {
      const differences = definitionDifferences(byId, incoming);
      if (differences.length === 0) {
        entries.push({
          kind: "identical_by_id",
          incoming_id: incoming.id,
          incoming_name: incoming.name,
          base_id: byId.id,
          base_name: byId.name,
          final_id: byId.id,
          final_name: byId.name,
          action: "none",
          conflict: null,
        });
        idMap.push({
          incoming_id: incoming.id,
          final_id: byId.id,
          incoming_name: incoming.name,
          final_name: byId.name,
          outcome: "identical_by_id",
        });
        continue;
      }
      const conflict: TokenMergeConflict = {
        type: "same_id_different_content",
        base_id: byId.id,
        incoming_id: incoming.id,
        base_name: byId.name,
        incoming_name: incoming.name,
        differences,
        message: `token id '${incoming.id.value}' exists in both collections with different ${differences.join(
          ", ",
        )} ('${byId.name}' vs '${incoming.name}'); resolve manually before applying`,
      };
      entries.push({
        kind: "id_conflict",
        incoming_id: incoming.id,
        incoming_name: incoming.name,
        base_id: byId.id,
        base_name: byId.name,
        final_id: null,
        final_name: null,
        action: "blocked",
        conflict,
      });
      conflicts.push(conflict);
      hasBlockingConflicts = true;
      idMap.push({
        incoming_id: incoming.id,
        final_id: incoming.id,
        incoming_name: incoming.name,
        final_name: incoming.name,
        outcome: "id_conflict",
      });
      continue;
    }

    const byName = baseByName.get(incoming.name);
    if (byName) {
      const differences = definitionDifferences(byName, incoming);
      const renamed = uniqueName(`${incoming.name}${suffix}`, takenNames);
      takenNames.add(renamed);
      const conflict: TokenMergeConflict = {
        type: "same_name_different_id",
        base_id: byName.id,
        incoming_id: incoming.id,
        base_name: byName.name,
        incoming_name: incoming.name,
        differences,
        message: `token name '${incoming.name}' exists with different id ('${byName.id.value}' vs '${incoming.id.value}'); incoming renamed to '${renamed}'`,
      };
      conflicts.push(conflict);
      const renamedToken: Token = { ...incoming, name: renamed };
      entries.push({
        kind: "renamed_by_name_conflict",
        incoming_id: incoming.id,
        incoming_name: incoming.name,
        base_id: byName.id,
        base_name: byName.name,
        final_id: incoming.id,
        final_name: renamed,
        action: "create",
        conflict,
      });
      idMap.push({
        incoming_id: incoming.id,
        final_id: incoming.id,
        incoming_name: incoming.name,
        final_name: renamed,
        outcome: "renamed_by_name_conflict",
      });
      operations.push({ kind: "CreateToken", token: renamedToken });
      continue;
    }

    // No ID or name collision; still avoid duplicate names inside the incoming batch.
    const finalName = takenNames.has(incoming.name)
      ? uniqueName(`${incoming.name}${suffix}`, takenNames)
      : incoming.name;
    takenNames.add(finalName);
    const tokenToAdd: Token = finalName === incoming.name ? { ...incoming } : { ...incoming, name: finalName };
    entries.push({
      kind: "add",
      incoming_id: incoming.id,
      incoming_name: incoming.name,
      base_id: null,
      base_name: null,
      final_id: incoming.id,
      final_name: finalName,
      action: "create",
      conflict: null,
    });
    idMap.push({
      incoming_id: incoming.id,
      final_id: incoming.id,
      incoming_name: incoming.name,
      final_name: finalName,
      outcome: "add",
    });
    operations.push({ kind: "CreateToken", token: tokenToAdd });
  }

  return {
    base_document_id: options.base_document_id ?? null,
    incoming_label: incomingLabel,
    entries,
    conflicts,
    id_map: idMap,
    operations,
    has_blocking_conflicts: hasBlockingConflicts,
  };
}
