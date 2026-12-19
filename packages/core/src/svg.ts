// SVG sanitization — M2-02.
// Strips executable constructs from SVG markup and returns explicit diagnostics.
// Implemented with string/regex operations only (no DOMParser) so it runs in
// Node and browser alike.

import { isUnsafeUri, type SanitizeDiagnostic, type SanitizedSvg } from "./types";
import {
  SVG_LIMITS,
  SVG_PARSE_BUDGET_MS,
  budgetExceeded,
  type ParserBudget,
  type SvgLimits,
} from "./parserLimits";

export interface SvgSanitizeOptions {
  limits?: Partial<SvgLimits>;
  budget?: ParserBudget;
}

const ATTR_URI_TARGETS = new Set(["href", "xlink:href", "src"]);

const DOCTYPE_RE = /<!DOCTYPE[^>]*>/gi;
const ENTITY_RE = /<!ENTITY\b[^>]*>/gi;
const SCRIPT_RE = /<script\b[^>]*>([\s\S]*?)<\/script>|<script\b[^>]*\s*\/>/gi;
const FOREIGNOBJECT_RE =
  /<foreignobject\b[^>]*>([\s\S]*?)<\/foreignobject>|<foreignobject\b[^>]*\s*\/>/gi;
const FIRST_TAG_RE = /<([a-zA-Z][a-zA-Z0-9]*)\b/;
const ON_ATTR_RE = /\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>\/]+)/gi;
const STYLE_ATTR_RE = /\s+style\s*=\s*(?:"[^"]*"|'[^']*')/gi;
const UNSAFE_URL_RE = /url\s*\(\s*['"]?(javascript|data|vbscript|file):[^)]*\)/gi;

function attrName(match: string): string {
  const trimmed = match.trim();
  const eq = trimmed.indexOf("=");
  return eq === -1 ? trimmed : trimmed.slice(0, eq);
}

function attrValue(match: string): string {
  const eq = match.indexOf("=");
  if (eq === -1) return "";
  return match.slice(eq + 1).replace(/^["']|["']$/g, "").trim();
}

function stripUnsafeUriAttributes(svg: string, target: string): {
  svg: string;
  stripped: string[];
} {
  const stripped: string[] = [];
  const regex = new RegExp(`\\s+${target}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>\\/]+)`, "gi");
  const cleaned = svg.replace(regex, (match) => {
    const value = attrValue(match);
    if (isUnsafeUri(value)) {
      stripped.push(value);
      return "";
    }
    return match;
  });
  return { svg: cleaned, stripped };
}

export function sanitizeSvg(input: string, options?: SvgSanitizeOptions): SanitizedSvg {
  const limits: SvgLimits = { ...SVG_LIMITS, ...options?.limits };
  const startedAt = (options?.budget?.now ?? (() => performance.now()))();
  const diagnostics: SanitizeDiagnostic[] = [];
  let svg = input;

  // SE09: size cap before any processing.
  const byteLength = new TextEncoder().encode(input).byteLength;
  if (byteLength > limits.maxBytes) {
    diagnostics.push({
      message: `SVG exceeds maximum size (${byteLength} bytes).`,
      severity: "unsupported",
      location: "root",
    });
    return { svg: "", diagnostics };
  }

  // SE09: nesting depth and element count caps, scanned on the original markup.
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;
  let depth = 0;
  let maxDepth = 0;
  let elements = 0;
  let tags = 0;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRe.exec(input)) !== null) {
    tags += 1;
    if (tags % 256 === 0 && budgetExceeded(options?.budget, SVG_PARSE_BUDGET_MS, startedAt)) {
      diagnostics.push({
        message: "SVG parse exceeded the time budget.",
        severity: "unsupported",
        location: "root",
      });
      return { svg: "", diagnostics };
    }
    const closing = tagMatch[1] === "/";
    const selfClosing = tagMatch[3] === "/";
    if (closing) {
      if (depth > 0) depth -= 1;
      continue;
    }
    elements += 1;
    if (elements > limits.maxElements) {
      diagnostics.push({
        message: `SVG exceeds maximum element count (${elements}).`,
        severity: "unsupported",
        location: "root",
      });
      return { svg: "", diagnostics };
    }
    if (!selfClosing) {
      depth += 1;
      if (depth > maxDepth) maxDepth = depth;
      if (maxDepth > limits.maxDepth) {
        diagnostics.push({
          message: `SVG exceeds maximum nesting depth (${maxDepth}).`,
          severity: "unsupported",
          location: "root",
        });
        return { svg: "", diagnostics };
      }
    }
  }

  // Detect prolog risks on the original input before any stripping.
  const hadDoctype = DOCTYPE_RE.test(input);
  const hadEntity = ENTITY_RE.test(input);

  // Strip DOCTYPE declarations (external entity risk).
  if (hadDoctype) {
    diagnostics.push({
      message: "Stripped DOCTYPE declaration (external entity risk).",
      severity: "stripped",
      location: "prolog",
    });
    svg = svg.replace(DOCTYPE_RE, "");
  }

  // Strip ENTITY declarations (external entity risk).
  if (hadEntity) {
    diagnostics.push({
      message: "Stripped ENTITY declaration (external entity risk).",
      severity: "stripped",
      location: "prolog",
    });
    svg = svg.replace(ENTITY_RE, "");
  }

  // Root element must be <svg>. Locate the first element tag (prolog text may
  // remain after declaration stripping, so do not anchor at the string start).
  const rootMatch = FIRST_TAG_RE.exec(svg);
  if (!rootMatch || rootMatch[1].toLowerCase() !== "svg") {
    diagnostics.push({
      message: "Root element is not <svg>; document rejected.",
      severity: "unsupported",
      location: "root",
    });
    return { svg: "", diagnostics };
  }

  // Strip <script> elements (with their content).
  svg = svg.replace(SCRIPT_RE, () => {
    diagnostics.push({
      message: "Stripped <script> element (executable content).",
      severity: "stripped",
      location: "script",
    });
    return "";
  });

  // Strip <foreignObject> elements (with their content).
  svg = svg.replace(FOREIGNOBJECT_RE, () => {
    diagnostics.push({
      message: "Stripped <foreignobject> element (unsafe external reference).",
      severity: "stripped",
      location: "foreignobject",
    });
    return "";
  });

  // Strip on* event handler attributes.
  svg = svg.replace(ON_ATTR_RE, (match) => {
    diagnostics.push({
      message: `Stripped event handler attribute "${attrName(match)}".`,
      severity: "stripped",
      location: `on*`,
    });
    return "";
  });

  // Strip unsafe URIs from href / xlink:href / src attributes.
  for (const target of ATTR_URI_TARGETS) {
    const { svg: cleaned, stripped } = stripUnsafeUriAttributes(svg, target);
    svg = cleaned;
    for (const value of stripped) {
      diagnostics.push({
        message: `Stripped unsafe URI attribute "${target}"="${value}".`,
        severity: "stripped",
        location: target,
      });
    }
  }

  // Strip unsafe url() references from style attributes.
  svg = svg.replace(STYLE_ATTR_RE, (match) => {
    const cleaned = match.replace(UNSAFE_URL_RE, "");
    if (cleaned !== match) {
      diagnostics.push({
        message: "Stripped unsafe url() references in style attribute.",
        severity: "stripped",
        location: "style",
      });
    }
    if (cleaned === ' style=""' || cleaned === " style=''") {
      return "";
    }
    return cleaned;
  });

  return { svg, diagnostics };
}