// W3C Design Tokens Community Group (DTCG) compatible export and import subset
// with explicit diagnostics/warnings for unsupported constructs.

import { isValidId, type Document, type Id, type Token, type TokenKind } from "./index";
import {
  colorValueToHex,
  effectiveArtworkTheme,
  parseColorValue,
  parseModeAlias,
  parseNonNegativeScalar,
  parseTypedTokenValue,
  resolveToken,
  validateTokensAndBindings,
  type ArtworkTheme,
  type TokenModes,
  type TypedTokenValue,
} from "./tokens";

export interface DtcgDiagnostic {
  code: string;
  token_id?: string;
  path?: string;
  message: string;
}

export interface DtcgExportOptions {
  theme?: ArtworkTheme;
  include_extensions?: boolean;
}

export interface DtcgExportResult {
  dtcg: Record<string, unknown>;
  warnings: DtcgDiagnostic[];
}

export interface DtcgImportResult {
  tokens: Token[];
  warnings: DtcgDiagnostic[];
  errors: DtcgDiagnostic[];
}

function normalizeSegments(name: string): string[] {
  const parts = name
    .split(/[./]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return ["token"];
  return parts.map((part) => {
    const cleaned = part.replace(/[^a-zA-Z0-9_-]/g, "-").replace(/^-+|-+$/g, "");
    if (cleaned.length === 0 || cleaned.startsWith("$")) {
      return `t-${cleaned.replace(/^\$+/, "")}`;
    }
    return cleaned;
  });
}

function formatPx(v: number): string {
  return `${v}px`;
}

function insertAtPath(root: Record<string, unknown>, segments: string[], leaf: unknown): void {
  if (segments.length === 0) return;
  let cur = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const key = segments[i]!;
    const existing = cur[key];
    if (typeof existing !== "object" || existing === null || Array.isArray(existing)) {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[segments[segments.length - 1]!] = leaf;
}

function typedValueToDtcg(typed: TypedTokenValue): unknown {
  switch (typed.kind) {
    case "color":
      return colorValueToHex(typed.value);
    case "spacing":
    case "radius":
      return formatPx(typed.value);
    case "typography": {
      const t = typed.value;
      const obj: Record<string, unknown> = {
        fontFamily: t.font_family,
        fontSize: formatPx(t.font_size),
        fontWeight: t.font_weight,
        lineHeight: formatPx(t.line_height),
      };
      if (t.letter_spacing !== undefined) {
        obj.letterSpacing = formatPx(t.letter_spacing);
      }
      return obj;
    }
  }
}

export function exportTokensToDtcg(
  document: Document,
  options?: DtcgExportOptions,
): DtcgExportResult {
  const theme = options?.theme ?? effectiveArtworkTheme(document);
  const includeExtensions = options?.include_extensions ?? true;
  const otherTheme: ArtworkTheme = theme === "light" ? "dark" : "light";

  const warnings: DtcgDiagnostic[] = [];
  const pathById = new Map<string, string>();
  const usedPaths = new Set<string>();

  for (const token of document.tokens) {
    const segments = normalizeSegments(token.name);
    let joined = segments.join(".");
    if (usedPaths.has(joined)) {
      segments[segments.length - 1] = `${segments[segments.length - 1]}-${token.id.value}`;
      const newJoined = segments.join(".");
      warnings.push({
        code: "NAME_COLLISION",
        token_id: token.id.value,
        path: newJoined,
        message: `token '${token.name}' collided on DTCG path '${joined}'; disambiguated as '${newJoined}'`,
      });
      joined = newJoined;
    }
    usedPaths.add(joined);
    pathById.set(token.id.value, joined);
  }

  const root: Record<string, unknown> = {};
  for (const token of document.tokens) {
    const pathStr = pathById.get(token.id.value)!;
    const segments = pathStr.split(".");
    const dtcgType =
      token.kind.kind === "color"
        ? "color"
        : token.kind.kind === "typography"
          ? "typography"
          : "dimension";

    if ((token.kind.kind === "spacing" || token.kind.kind === "radius") && !includeExtensions) {
      warnings.push({
        code: "DIMENSION_KIND_LOSS",
        token_id: token.id.value,
        path: pathStr,
        message: `token '${token.name}' (${token.kind.kind}) exported as DTCG 'dimension' without $extensions; spacing vs radius distinction is not preserved`,
      });
    }

    const modeEntry = token.modes?.[theme];
    const modeAliasParsed = modeEntry !== undefined ? parseModeAlias(modeEntry) : null;
    const modeAlias = modeAliasParsed && modeAliasParsed.ok ? modeAliasParsed.id : null;
    const otherModeEntry = token.modes?.[otherTheme];

    if (otherModeEntry !== undefined && otherModeEntry !== null) {
      warnings.push({
        code: "THEME_MODES_SUBSET",
        token_id: token.id.value,
        path: pathStr,
        message: `token '${token.name}' defines multiple artwork theme modes; standard DTCG $value exported ${theme} mode only`,
      });
    }
    if (modeAlias) {
      warnings.push({
        code: "PER_MODE_ALIAS_FLATTENED",
        token_id: token.id.value,
        path: pathStr,
        message: `token '${token.name}' uses a per-mode alias in ${theme}; flattened to DTCG alias reference`,
      });
    }

    const effectiveAlias =
      modeAlias ?? (modeEntry === undefined || modeEntry === null ? token.alias : null);

    let dtcgValue: unknown = null;
    if (effectiveAlias) {
      const targetPath = pathById.get(effectiveAlias.value);
      if (targetPath) {
        dtcgValue = `{${targetPath}}`;
      } else {
        warnings.push({
          code: "UNRESOLVED_ALIAS",
          token_id: token.id.value,
          path: pathStr,
          message: `token '${token.name}' references unknown alias '${effectiveAlias.value}'`,
        });
      }
    } else {
      const resolved = resolveToken(document.tokens, token.id, theme);
      if (resolved.ok) {
        if (resolved.value.missing_theme_value) {
          warnings.push({
            code: "MISSING_THEME_VALUE",
            token_id: token.id.value,
            path: pathStr,
            message: `token '${token.name}' lacks explicit ${theme} mode value; exported fallback value`,
          });
        }
        dtcgValue = typedValueToDtcg(resolved.value.typed);
      } else {
        warnings.push({
          code: "TOKEN_RESOLUTION_FAILED",
          token_id: token.id.value,
          path: pathStr,
          message: resolved.error.message,
        });
      }
    }

    const leaf: Record<string, unknown> = {
      $type: dtcgType,
      $value: dtcgValue,
    };
    if (includeExtensions) {
      const lhExt: Record<string, unknown> = {
        id: token.id.value,
        kind: token.kind.kind,
      };
      if (token.modes && (token.modes.light !== undefined || token.modes.dark !== undefined)) {
        lhExt.modes = token.modes;
      }
      leaf.$extensions = {
        "com.layouthero": lhExt,
      };
    }
    insertAtPath(root, segments, leaf);
  }

  let boundNodeCount = 0;
  for (const page of document.manifest.pages) {
    for (const n of page.nodes) {
      const b = n.token_bindings;
      if (b && (b.fill || b.typography || b.gap || b.padding || b.radius)) {
        boundNodeCount += 1;
      }
    }
  }
  for (const comp of document.components) {
    for (const n of comp.nodes) {
      const b = n.token_bindings;
      if (b && (b.fill || b.typography || b.gap || b.padding || b.radius)) {
        boundNodeCount += 1;
      }
    }
  }
  if (boundNodeCount > 0) {
    warnings.push({
      code: "NODE_BINDINGS_OMITTED",
      message: `${boundNodeCount} node(s) have token bindings; DTCG token JSON carries token definitions only`,
    });
  }

  return { dtcg: root, warnings };
}

interface CollectedEntry {
  id: Id;
  path: string;
  kind: TokenKind["kind"];
  value: unknown;
  aliasPath: string | null;
  modes?: TokenModes;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseDtcgDimension(
  raw: unknown,
  label: string,
): { ok: true; value: number } | { ok: false; error: string } {
  if (typeof raw === "number") {
    return parseNonNegativeScalar(raw, label);
  }
  if (typeof raw !== "string") {
    return { ok: false, error: `${label} must be a px string or number` };
  }
  const trimmed = raw.trim();
  if (!trimmed.endsWith("px")) {
    return { ok: false, error: `unsupported dimension unit in '${trimmed}' (only px supported)` };
  }
  const num = Number(trimmed.slice(0, -2).trim());
  return parseNonNegativeScalar(num, label);
}

function parseDtcgConcreteValue(
  kind: TokenKind["kind"],
  raw: unknown,
): { ok: true; value: unknown } | { ok: false; error: string } {
  switch (kind) {
    case "color":
      return parseColorValue(raw);
    case "spacing":
      return parseDtcgDimension(raw, "spacing");
    case "radius":
      return parseDtcgDimension(raw, "radius");
    case "typography": {
      if (!isPlainObject(raw)) {
        return { ok: false, error: "typography $value must be an object" };
      }
      const ffRaw = raw.fontFamily ?? raw.font_family;
      const fontFamily =
        typeof ffRaw === "string"
          ? ffRaw
          : Array.isArray(ffRaw) && typeof ffRaw[0] === "string"
            ? ffRaw[0]
            : null;
      if (!fontFamily) {
        return { ok: false, error: "typography.fontFamily must be a string" };
      }
      const fsRes = parseDtcgDimension(raw.fontSize ?? raw.font_size, "typography.fontSize");
      if (!fsRes.ok) return fsRes;
      const fw = raw.fontWeight ?? raw.font_weight;
      if (typeof fw !== "number" || !Number.isInteger(fw)) {
        return { ok: false, error: "typography.fontWeight must be an integer" };
      }
      const lhRaw = raw.lineHeight ?? raw.line_height;
      let lh: number;
      if (typeof lhRaw === "number") {
        lh = lhRaw;
      } else {
        const lhRes = parseDtcgDimension(lhRaw, "typography.lineHeight");
        if (!lhRes.ok) return lhRes;
        lh = lhRes.value;
      }
      const candidate: Record<string, unknown> = {
        font_family: fontFamily,
        font_size: fsRes.value,
        line_height: lh,
        font_weight: fw,
      };
      const lsRaw = raw.letterSpacing ?? raw.letter_spacing;
      if (lsRaw !== undefined && lsRaw !== null) {
        if (typeof lsRaw === "number") {
          candidate.letter_spacing = lsRaw;
        } else if (typeof lsRaw === "string" && lsRaw.trim().endsWith("px")) {
          const parsed = Number(lsRaw.trim().slice(0, -2).trim());
          if (!Number.isFinite(parsed)) {
            return { ok: false, error: "invalid letterSpacing" };
          }
          candidate.letter_spacing = parsed;
        } else {
          return { ok: false, error: "unsupported letterSpacing unit" };
        }
      }
      const validated = parseTypedTokenValue("typography", candidate);
      return validated.ok ? { ok: true, value: validated.value.value } : validated;
    }
  }
}

export function importTokensFromDtcg(raw: unknown): DtcgImportResult {
  const warnings: DtcgDiagnostic[] = [];
  const errors: DtcgDiagnostic[] = [];
  if (!isPlainObject(raw)) {
    errors.push({ code: "INVALID_FORMAT", message: "DTCG root must be a JSON object" });
    return { tokens: [], warnings, errors };
  }

  const entries: CollectedEntry[] = [];
  const walk = (
    obj: Record<string, unknown>,
    prefix: string[],
    inheritedType: string | null,
  ): void => {
    const groupType = typeof obj.$type === "string" ? obj.$type : inheritedType;
    if (Object.prototype.hasOwnProperty.call(obj, "$value")) {
      const path = prefix.join(".");
      const extObj = isPlainObject(obj.$extensions)
        ? (obj.$extensions["com.layouthero"] as Record<string, unknown> | undefined)
        : undefined;
      const extId =
        isPlainObject(extObj) && typeof extObj.id === "string" && isValidId(extObj.id)
          ? extObj.id
          : null;
      const fallbackId = `tok-${path.replace(/\./g, "-")}`;
      const id: Id = { value: extId ?? (isValidId(fallbackId) ? fallbackId : `tok-${entries.length + 1}`) };

      const extKind =
        isPlainObject(extObj) &&
        (extObj.kind === "color" ||
          extObj.kind === "typography" ||
          extObj.kind === "spacing" ||
          extObj.kind === "radius")
          ? extObj.kind
          : null;

      const dtcgType = typeof obj.$type === "string" ? obj.$type : inheritedType;
      let kind: TokenKind["kind"] | null = extKind;
      if (!kind) {
        if (dtcgType === "color") kind = "color";
        else if (dtcgType === "typography") kind = "typography";
        else if (dtcgType === "dimension") {
          kind = path.toLowerCase().includes("radius") ? "radius" : "spacing";
        } else if (dtcgType) {
          warnings.push({
            code: "UNSUPPORTED_DTCG_TYPE",
            token_id: id.value,
            path,
            message: `unsupported DTCG $type '${dtcgType}'; token skipped`,
          });
          return;
        } else {
          warnings.push({
            code: "MISSING_DTCG_TYPE",
            token_id: id.value,
            path,
            message: "missing DTCG $type; token skipped",
          });
          return;
        }
      }

      const modes =
        isPlainObject(extObj) && isPlainObject(extObj.modes)
          ? (extObj.modes as TokenModes)
          : undefined;

      const rawVal = obj.$value;
      if (typeof rawVal === "string" && rawVal.trim().startsWith("{") && rawVal.trim().endsWith("}")) {
        entries.push({
          id,
          path,
          kind,
          value: null,
          aliasPath: rawVal.trim().slice(1, -1).trim(),
          modes,
        });
        return;
      }

      const parsed = parseDtcgConcreteValue(kind, rawVal);
      if (!parsed.ok) {
        warnings.push({
          code: "UNSUPPORTED_DTCG_VALUE",
          token_id: id.value,
          path,
          message: parsed.error,
        });
        return;
      }
      entries.push({
        id,
        path,
        kind,
        value: parsed.value,
        aliasPath: null,
        modes,
      });
      return;
    }

    for (const [key, val] of Object.entries(obj)) {
      if (key.startsWith("$")) continue;
      if (isPlainObject(val)) {
        walk(val, [...prefix, key], groupType);
      }
    }
  };

  walk(raw, [], null);

  const pathToId = new Map<string, Id>();
  for (const entry of entries) {
    pathToId.set(entry.path, entry.id);
  }

  const tokens: Token[] = [];
  for (const entry of entries) {
    let alias: Id | null = null;
    let value: unknown = null;
    if (entry.aliasPath !== null) {
      const target = pathToId.get(entry.aliasPath);
      if (!target) {
        errors.push({
          code: "UNKNOWN_ALIAS",
          token_id: entry.id.value,
          path: entry.path,
          message: `token '${entry.path}' references unknown DTCG alias '{${entry.aliasPath}}'`,
        });
        continue;
      }
      alias = target;
    } else {
      value = entry.value;
    }
    tokens.push({
      id: entry.id,
      name: entry.path,
      kind: { kind: entry.kind },
      value,
      alias,
      ...(entry.modes ? { modes: entry.modes } : {}),
    });
  }

  const valErr = validateTokensAndBindings(tokens, [], []);
  if (valErr) {
    errors.push({
      code: valErr.code,
      message: valErr.message,
    });
  }

  return { tokens, warnings, errors };
}
