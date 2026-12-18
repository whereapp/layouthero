// HTML/CSS semantic export — M4-02.
// Converts LayoutHero Document to semantic HTML + CSS with tokens, layout, and diagnostics.
import type { Document, Node, Id, Paint } from "@layouthero/core";
import type {
  ExportOptions,
  ExportResult,
  ExportDiagnostic,
  ExportContext,
} from "./types";
import {
  isSupportedKind,
  isSupportedLayout,
} from "./types";

const CSS_UNIT = "px";

function escapeCssIdent(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function paintToCss(paint: Paint): string | null {
  if (paint.kind !== "solid") return null;
  const { r, g, b, a } = paint;
  if (a < 1) return `rgba(${r},${g},${b},${a / 255})`;
  return `rgb(${r},${g},${b})`;
}

function layoutToCss(node: Node): Record<string, string> {
  const { layout } = node;
  const pad = (v: number): string => `${v}${CSS_UNIT}`;
  const out: Record<string, string> = { display: "block" };

  if (layout.kind === "row" || layout.kind === "column" || layout.kind === "wrap" || layout.kind === "grid") {
    out.padding = `${pad(layout.padding.top)} ${pad(layout.padding.right)} ${pad(layout.padding.bottom)} ${pad(layout.padding.left)}`;
  }

  if (layout.kind === "row") {
    out.display = "flex";
    out.flexDirection = "row";
    out.gap = pad(layout.gap);
    out.alignItems =
      layout.align === "start" ? "flex-start" : layout.align === "center" ? "center" : layout.align === "end" ? "flex-end" : "stretch";
    out.justifyContent = "flex-start";
  } else if (layout.kind === "column") {
    out.display = "flex";
    out.flexDirection = "column";
    out.gap = pad(layout.gap);
    out.alignItems =
      layout.align === "start" ? "flex-start" : layout.align === "center" ? "center" : layout.align === "end" ? "flex-end" : "stretch";
    out.justifyContent = "flex-start";
  } else {
    out.display = "block";
  }
  return out;
}

function geometryToCss(node: Node): Record<string, string> {
  const { geometry, size_mode, min, max } = node;
  const out: Record<string, string> = {};
  const px = (v: number): string => `${v}${CSS_UNIT}`;

  if (size_mode[0] === "fixed") {
    out.width = px(geometry.width);
    out.minWidth = px(min[0]);
    out.maxWidth = px(max[0]);
  } else if (size_mode[0] === "fill") {
    out.width = "100%";
    out.minWidth = px(min[0]);
    out.maxWidth = px(max[0]);
  } else {
    out.minWidth = px(min[0]);
    out.maxWidth = px(max[0]);
  }

  if (size_mode[1] === "fixed") {
    out.height = px(geometry.height);
    out.minHeight = px(min[1]);
    out.maxHeight = px(max[1]);
  } else if (size_mode[1] === "fill") {
    out.height = "100%";
    out.minHeight = px(min[1]);
    out.maxHeight = px(max[1]);
  } else {
    out.minHeight = px(min[1]);
    out.maxHeight = px(max[1]);
  }

  return out;
}

function tokenVariableName(tokenId: Id): string {
  return `--lh-token-${escapeCssIdent(tokenId.value)}`;
}

function collectTokens(document: Document, context: ExportContext): void {
  for (const token of document.tokens) {
    if (token.alias) continue;
    context.tokenMap.set(token.id, tokenVariableName(token.id));
  }
}

function resolveTokenValue(document: Document, tokenId: Id): string | null {
  const token = document.tokens.find((t) => t.id.value === tokenId.value);
  if (!token) return null;
  if (token.kind.kind === "color" && typeof token.value === "object" && token.value !== null && "r" in token.value) {
    const v = token.value as { r: number; g: number; b: number; a: number };
    return `rgb(${v.r},${v.g},${v.b})`;
  }
  if (typeof token.value === "number") return `${token.value}${CSS_UNIT}`;
  if (typeof token.value === "string") return token.value;
  return null;
}

function nodeToHtmlClass(node: Node): string {
  const parts: string[] = ["lh-node", `lh-kind-${escapeCssIdent(node.kind)}`, `lh-id-${escapeCssIdent(node.id.value)}`];
  if (node.locked) parts.push("lh-locked");
  if (!node.visible) parts.push("lh-hidden");
  return parts.join(" ");
}

function exportNode(
  node: Node,
  document: Document,
  context: ExportContext,
  depth = 0,
): { html: string; css: string; diagnostics: ExportDiagnostic[] } {
  const diags: ExportDiagnostic[] = [];
  const cssRules: string[] = [];

  if (!isSupportedKind(node.kind)) {
    diags.push({
      ruleId: "UNSUPPORTED_NODE_KIND",
      severity: "warning",
      nodeId: node.id,
      message: `Node kind "${node.kind}" is not supported for export. Rendered as generic div.`,
      suggestion: "Use frame, group, rect, ellipse, text, image, or instance.",
    });
  }

  if (!isSupportedLayout(node.layout.kind)) {
    diags.push({
      ruleId: "UNSUPPORTED_LAYOUT_KIND",
      severity: "warning",
      nodeId: node.id,
      message: `Layout kind "${node.layout.kind}" is not supported for export. Rendered as block.`,
      suggestion: "Use none, row, or column layout.",
    });
  }

  const className = `lh-${escapeCssIdent(node.id.value)}`;
  const cssProps: string[] = [];

  const geom = geometryToCss(node);
  for (const [k, v] of Object.entries(geom)) {
    cssProps.push(`  ${k}: ${v};`);
  }

  const flexCss = layoutToCss(node);
  for (const [k, v] of Object.entries(flexCss)) {
    if (k === "display") continue;
    cssProps.push(`  ${k}: ${v};`);
  }

  if (node.paint.kind === "solid") {
    const color = paintToCss(node.paint);
    if (color) cssProps.push(`  background-color: ${color};`);
  }

  if (node.token_bindings) {
    const { fill, gap, padding: padBinding } = node.token_bindings;
    if (fill) {
      const val = resolveTokenValue(document, fill);
      if (val) {
        cssProps.push(`  background-color: var(--lh-token-${escapeCssIdent(fill.value)});`);
      } else {
        diags.push({
          ruleId: "UNRESOLVED_TOKEN",
          severity: "warning",
          nodeId: node.id,
          message: `Token binding fill references unresolved token ${fill.value}.`,
        });
      }
    }
    if (gap) {
      context.tokenMap.set(gap, tokenVariableName(gap));
      cssProps.push(`  gap: var(--lh-token-${escapeCssIdent(gap.value)});`);
    }
    if (padBinding) {
      context.tokenMap.set(padBinding, tokenVariableName(padBinding));
      cssProps.push(`  padding: var(--lh-token-${escapeCssIdent(padBinding.value)});`);
    }
  }

  cssProps.push(`  position: absolute;`);
  cssProps.push(`  left: ${node.geometry.x}${CSS_UNIT};`);
  cssProps.push(`  top: ${node.geometry.y}${CSS_UNIT};`);
  cssProps.push(`  transform: rotate(${node.geometry.rotation}rad);`);

  cssRules.push(`.${className} {`);
  cssRules.push(...cssProps);
  cssRules.push("}");

  let childrenHtml = "";
  for (const childId of node.children) {
    const child = document.manifest.pages.flatMap((p) => p.nodes).find((n) => n.id.value === childId.value);
    if (child) {
      const result = exportNode(child, document, context, depth + 1);
      childrenHtml += result.html;
      for (const line of result.css.split("\n")) {
        if (line.trim()) cssRules.push(line);
      }
      diags.push(...result.diagnostics);
    }
  }

  let innerHtml = childrenHtml;
  if (node.text && "characters" in node.text) {
    innerHtml = `${node.text.characters}${childrenHtml}`;
  } else if (node.kind === "text" && !childrenHtml) {
    innerHtml = node.name;
  }

  const html = `<div class="${nodeToHtmlClass(node)} ${className}">${innerHtml}</div>`;

  return { html, css: cssRules.join("\n"), diagnostics: diags };
}

function collectAllRootNodes(document: Document): Node[] {
  const nodes: Node[] = [];
  for (const page of document.manifest.pages) {
    for (const rootId of page.ordered_root_ids) {
      const root = page.nodes.find((n) => n.id.value === rootId.value);
      if (root) nodes.push(root);
    }
  }
  return nodes;
}

export function exportHtml(document: Document, options: ExportOptions): ExportResult {
  const context: ExportContext = {
    document,
    options,
    tokenMap: new Map(),
    componentMap: new Map(),
    diagnostics: [],
  };

  collectTokens(document, context);

  let css = "";
  let htmlParts: string[] = [];

  for (const root of collectAllRootNodes(document)) {
    const result = exportNode(root, document, context);
    htmlParts.push(result.html);
    css += result.css + "\n";
    context.diagnostics.push(...result.diagnostics);
  }

  let tokenCss = ":root {\n";
  for (const [tid] of context.tokenMap) {
    const token = document.tokens.find((t) => t.id.value === tid.value);
    if (token) {
      const val = resolveTokenValue(document, tid);
      if (val) tokenCss += `  ${tokenVariableName(tid)}: ${val};\n`;
    }
  }
  tokenCss += "}\n";

  const fullCss = tokenCss + css;
  const fullHtml = [
    "<!DOCTYPE html>",
    `<html lang="en">`,
    "<head>",
    "<meta charset=\"UTF-8\">",
    `<meta name="viewport" content="width=${options.width ?? 1440}, initial-scale=1.0">`,
    `<title>${document.manifest.title}</title>`,
    "<style>",
    fullCss,
    "</style>",
    "</head>",
    "<body>",
    `<div class="lh-document" id="${document.manifest.document_id.value}">`,
    ...htmlParts,
    "</div>",
    "</body>",
    "</html>",
  ].join("\n");

  const hasErrors = context.diagnostics.some((d) => d.severity === "error");

  return {
    format: "html",
    revision: document.manifest.revision,
    documentId: document.manifest.document_id,
    files: [
      { path: `document-${document.manifest.document_id.value}.html`, content: fullHtml },
      { path: `document-${document.manifest.document_id.value}.css`, content: fullCss },
    ],
    diagnostics: context.diagnostics,
    supported: !hasErrors,
    generatedAt: new Date().toISOString(),
  };
}

function exportReactNode(
  node: Node,
  document: Document,
  context: ExportContext,
): { component: string; diagnostics: ExportDiagnostic[] } {
  const diags: ExportDiagnostic[] = [];
  const className = `LH${escapeCssIdent(node.id.value)}`;
  const styleProps: string[] = [];

  const geom = geometryToCss(node);
  for (const [k, v] of Object.entries(geom)) {
    const camelKey = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    styleProps.push(`${camelKey}: "${v}"`);
  }

  const flexCss = layoutToCss(node);
  for (const [k, v] of Object.entries(flexCss)) {
    if (k === "display") continue;
    const camelKey = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    styleProps.push(`${camelKey}: "${v}"`);
  }

  if (node.paint.kind === "solid") {
    const color = paintToCss(node.paint);
    if (color) styleProps.push(`backgroundColor: "${color}"`);
  }

  styleProps.push(`left: "${node.geometry.x}${CSS_UNIT}"`);
  styleProps.push(`top: "${node.geometry.y}${CSS_UNIT}"`);
  styleProps.push(`transform: "rotate(${node.geometry.rotation}rad)"`);

  const styleObj = `{${styleProps.join(",")}}`;

  let childrenJsx = "";
  for (const childId of node.children) {
    const child = document.manifest.pages.flatMap((p) => p.nodes).find((n) => n.id.value === childId.value);
    if (child) {
      const result = exportReactNode(child, document, context);
      const childClassName = `LH${escapeCssIdent(child.id.value)}`;
      childrenJsx += `<${childClassName} />\n`;
      diags.push(...result.diagnostics);
    }
  }

  const component = `export const ${className} = () => React.createElement("div", { className: "lh-node lh-kind-${escapeCssIdent(node.kind)} lh-id-${escapeCssIdent(node.id.value)}", style: ${styleObj} }, ${childrenJsx ? childrenJsx.trim() : "null"});`;

  return { component, diagnostics: diags };
}

export function exportReact(document: Document, options: ExportOptions): ExportResult {
  const context: ExportContext = {
    document,
    options,
    tokenMap: new Map(),
    componentMap: new Map(),
    diagnostics: [],
  };

  collectTokens(document, context);

  let componentCode = "";
  let diagnostics: ExportDiagnostic[] = [];

  for (const root of collectAllRootNodes(document)) {
    const result = exportReactNode(root, document, context);
    componentCode += result.component + "\n\n";
    diagnostics.push(...result.diagnostics);
  }

  const tokenContextCode = "import { createContext, useContext } from 'react';\n\nexport const TokenContext = createContext<Record<string, string>>({});\n\n";

  const tsxContent = `import React from 'react';\n${tokenContextCode}${componentCode}`;

  const hasErrors = diagnostics.some((d) => d.severity === "error");

  return {
    format: "react",
    revision: document.manifest.revision,
    documentId: document.manifest.document_id,
    files: [
      { path: `Document-${document.manifest.document_id.value}.tsx`, content: tsxContent },
    ],
    diagnostics,
    supported: !hasErrors,
    generatedAt: new Date().toISOString(),
  };
}
