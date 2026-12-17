import {
  contrastRatio,
  createId,
  parseTypedTokenValue,
  resolveToken,
  tokenUsage,
  wouldCreateAliasCycle,
  type ArtworkTheme,
  type ColorValue,
  type Document,
  type Id,
  type Operation,
  type Token,
  type TokenBindingProperty,
  type TokenKind,
  type TokenModes,
  type TokenPatch,
} from "@layouthero/core";
import type { CanvasBatch } from "./types.ts";

export type TokenCommandResult =
  | { ok: true; batch: CanvasBatch; tokenId?: string }
  | { ok: false; message: string };

function batch(document: Document, operations: Operation[]): CanvasBatch {
  return { expected_revision: document.manifest.revision, operations };
}

function validateTokenInputs(
  tokens: readonly Token[],
  tokenId: Id,
  name: string,
  kind: TokenKind["kind"],
  value: unknown,
  alias: Id | null,
  modes?: TokenModes | null,
): string | null {
  if (name.trim().length === 0) {
    return "Nazwa tokenu nie może być pusta.";
  }
  if (alias) {
    const target = tokens.find((t) => t.id.value === alias.value);
    if (!target) {
      return `Nieznany token docelowy aliasu (${alias.value}).`;
    }
    if (target.kind.kind !== kind) {
      return `Alias wymaga tokenu typu ${kind}, a wybrano ${target.kind.kind}.`;
    }
    if (wouldCreateAliasCycle(tokens, tokenId, alias)) {
      return `Alias do '${target.name}' utworzyłby cykl zależności.`;
    }
  } else {
    const valRes = parseTypedTokenValue(kind, value);
    if (!valRes.ok) {
      return valRes.error;
    }
  }

  if (modes) {
    for (const theme of ["light", "dark"] as const) {
      const entry = modes[theme];
      if (entry === undefined || entry === null) continue;
      if (
        typeof entry === "object" &&
        !Array.isArray(entry) &&
        entry !== null &&
        "alias" in entry &&
        typeof (entry as { alias?: unknown }).alias === "string"
      ) {
        const targetId = (entry as { alias: string }).alias;
        const target = tokens.find((t) => t.id.value === targetId);
        if (!target) {
          return `Nieznany alias trybu ${theme} (${targetId}).`;
        }
        if (target.kind.kind !== kind) {
          return `Alias trybu ${theme} wymaga typu ${kind}.`;
        }
        if (wouldCreateAliasCycle(tokens, tokenId, { value: targetId })) {
          return `Alias trybu ${theme} utworzyłby cykl zależności.`;
        }
      } else {
        const modeRes = parseTypedTokenValue(kind, entry);
        if (!modeRes.ok) {
          return `Tryb ${theme}: ${modeRes.error}`;
        }
      }
    }
  }
  return null;
}

export function createTokenCommand(input: {
  document: Document;
  id?: string;
  name: string;
  kind: TokenKind["kind"];
  value: unknown;
  alias?: Id | null;
  modes?: TokenModes | null;
}): TokenCommandResult {
  const tokenId: Id = input.id ? { value: input.id } : createId();
  if (input.document.tokens.some((t) => t.id.value === tokenId.value)) {
    return { ok: false, message: `Token o ID ${tokenId.value} już istnieje.` };
  }
  const alias = input.alias ?? null;
  const err = validateTokenInputs(
    input.document.tokens,
    tokenId,
    input.name,
    input.kind,
    input.value,
    alias,
    input.modes,
  );
  if (err) return { ok: false, message: err };

  const token: Token = {
    id: tokenId,
    name: input.name.trim(),
    kind: { kind: input.kind },
    value: input.value,
    alias,
    ...(input.modes && (input.modes.light !== undefined || input.modes.dark !== undefined)
      ? { modes: input.modes }
      : {}),
  };

  return {
    ok: true,
    tokenId: tokenId.value,
    batch: batch(input.document, [{ kind: "CreateToken", token }]),
  };
}

export function updateTokenCommand(input: {
  document: Document;
  id: string;
  patch: TokenPatch;
}): TokenCommandResult {
  const existing = input.document.tokens.find((t) => t.id.value === input.id);
  if (!existing) {
    return { ok: false, message: `Nie znaleziono tokenu ${input.id}.` };
  }
  const nextName = input.patch.name ?? existing.name;
  const nextValue = input.patch.value !== undefined ? input.patch.value : existing.value;
  const nextAlias = input.patch.alias !== undefined ? input.patch.alias : existing.alias;
  const nextModes =
    input.patch.modes !== undefined ? input.patch.modes : (existing.modes ?? null);

  const err = validateTokenInputs(
    input.document.tokens,
    existing.id,
    nextName,
    existing.kind.kind,
    nextValue,
    nextAlias,
    nextModes,
  );
  if (err) return { ok: false, message: err };

  return {
    ok: true,
    tokenId: existing.id.value,
    batch: batch(input.document, [
      {
        kind: "UpdateToken",
        id: existing.id,
        patch: {
          ...input.patch,
          ...(input.patch.name !== undefined ? { name: input.patch.name.trim() } : {}),
        },
      },
    ]),
  };
}

export function deleteTokenCommand(input: {
  document: Document;
  id: string;
  detach?: boolean;
}): TokenCommandResult {
  const existing = input.document.tokens.find((t) => t.id.value === input.id);
  if (!existing) {
    return { ok: false, message: `Nie znaleziono tokenu ${input.id}.` };
  }
  const usage = tokenUsage(input.document, existing.id);
  const totalRefs = usage.aliased_by.length + usage.node_bindings.length;
  if (totalRefs > 0 && !input.detach) {
    return {
      ok: false,
      message: `Token '${existing.name}' jest używany (${usage.node_bindings.length} powiązań warstw, ${usage.aliased_by.length} aliasów). Odepnij referencje przed usunięciem.`,
    };
  }

  const operations: Operation[] = [];
  if (input.detach) {
    for (const ref of usage.node_bindings) {
      operations.push({
        kind: "BindToken",
        node_id: ref.node_id,
        property: ref.property,
        token_id: null,
      });
    }
    for (const aliaserId of usage.aliased_by) {
      const aliaser = input.document.tokens.find((t) => t.id.value === aliaserId.value);
      if (!aliaser) continue;
      const resolved = resolveToken(input.document.tokens, aliaser.id, "light");
      const fallbackVal = resolved.ok ? resolved.value.typed.value : aliaser.value;
      operations.push({
        kind: "UpdateToken",
        id: aliaser.id,
        patch: {
          alias: null,
          value: fallbackVal,
        },
      });
    }
  }
  operations.push({ kind: "DeleteToken", id: existing.id });
  return {
    ok: true,
    tokenId: existing.id.value,
    batch: batch(input.document, operations),
  };
}

export function setArtworkThemeCommand(input: {
  document: Document;
  theme: ArtworkTheme;
}): TokenCommandResult {
  return {
    ok: true,
    batch: batch(input.document, [{ kind: "SetArtworkTheme", theme: input.theme }]),
  };
}

export function bindNodeTokenCommand(input: {
  document: Document;
  pageId: string;
  nodeId: string;
  property: TokenBindingProperty;
  tokenId: string | null;
  overrideKey?: string | null;
}): TokenCommandResult {
  const page = input.document.manifest.pages.find((p) => p.id.value === input.pageId);
  if (!page) {
    return { ok: false, message: `Strona ${input.pageId} nie należy do dokumentu.` };
  }
  const node = page.nodes.find((n) => n.id.value === input.nodeId);
  if (!node) {
    return { ok: false, message: `Warstwa ${input.nodeId} nie istnieje na tej stronie.` };
  }
  return {
    ok: true,
    batch: batch(input.document, [
      {
        kind: "BindToken",
        node_id: { value: input.nodeId },
        property: input.property,
        token_id: input.tokenId ? { value: input.tokenId } : null,
        ...(input.overrideKey ? { override_key: input.overrideKey } : {}),
      },
    ]),
  };
}

export function evaluateColorContrast(
  fg: ColorValue,
  bg: ColorValue,
): { ratio: number; level: "AAA" | "AA" | "AA Large" | "Low" } {
  const ratio = contrastRatio(fg, bg);
  const level = ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA Large" : "Low";
  return { ratio, level };
}
