// Quality rule checks — M4-01.
// Pure checks over Document: layout overflow, contrast, token validity, dimensions.
import {
  analyzeNodeLayoutDiagnostics,
  validateLayoutInput,
  validateSizingInput,
  type Document,
  type Id,
} from "@layouthero/core";
import { contrastRatio, type ColorValue } from "@layouthero/core";
import {
  contrastFailSeverity,
  defaultOptions,
  makeEvidence,
  QUALITY_RULE_VERSION,
  type QualityIssue,
  type QualityOptions,
  type QualityReport,
  type QualityRuleId,
  type QualitySeverity,
} from "./types";

const WHITE: ColorValue = { r: 255, g: 255, b: 255, a: 255 };

function layoutCodeToRule(code: string): QualityRuleId | null {
  switch (code) {
    case "OVERFLOW_HORIZONTAL": return "OVERFLOW_HORIZONTAL";
    case "OVERFLOW_VERTICAL": return "OVERFLOW_VERTICAL";
    case "OVERFLOW_BOTH": return "OVERFLOW_BOTH";
    case "FILL_IN_HUG_PARENT": return "FILL_IN_HUG_PARENT";
    case "INVALID_CONSTRAINT": return "INVALID_CONSTRAINT";
    case "CHILD_MIN_EXCEEDS_CONTAINER": return "CHILD_MIN_EXCEEDS_CONTAINER";
    case "PADDING_EXCEEDS_SIZE": return "PADDING_EXCEEDS_SIZE";
    default: return null;
  }
}

function layoutSeverity(code: string): QualitySeverity {
  if (code === "OVERFLOW_BOTH" || code === "INVALID_CONSTRAINT") return "error";
  if (code === "OVERFLOW_HORIZONTAL" || code === "OVERFLOW_VERTICAL") return "warning";
  return "warning";
}

export function checkLayoutOverflow(
  document: Document,
  evidence: { revision: number; snapshotHash: string }
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      const parentId = node.parent_id;
      if (!parentId) continue;
      const parent = page.nodes.find((n) => n.id.value === parentId.value);
      if (!parent || parent.layout.kind === "none") continue;
      const diags = analyzeNodeLayoutDiagnostics(document, page.id.value, node.id.value);
      for (const d of diags) {
        const ruleId = layoutCodeToRule(d.code);
        if (!ruleId) continue;
        issues.push({
          ruleId,
          severity: layoutSeverity(d.code),
          nodeId: node.id,
          message: d.message,
          evidence,
        });
      }
    }
  }
  return issues;
}

export function checkContrast(
  document: Document,
  options: Required<QualityOptions>,
  evidence: { revision: number; snapshotHash: string }
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const min = options.contrastMinRatio;
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      const paint = node.paint;
      if (paint.kind !== "solid") continue;
      const ratio = contrastRatio(paint as ColorValue, WHITE);
      if (ratio < min) {
        const severity = contrastFailSeverity(ratio, min);
        issues.push({
          ruleId: "CONTRAST_LOW",
          severity,
          nodeId: node.id,
          message: `Contrast ratio ${ratio.toFixed(2)} is below minimum ${min} (WCAG AA).`,
          evidence,
        });
      }
      for (const child of node.children) {
        const cNode = page.nodes.find((n) => n.id.value === child.value);
        if (!cNode || cNode.paint.kind !== "solid") continue;
        const cr = contrastRatio(cNode.paint as ColorValue, paint as ColorValue);
        if (cr < min) {
          issues.push({
            ruleId: "CONTRAST_LOW",
            severity: contrastFailSeverity(cr, min),
            nodeId: cNode.id,
            message: `Child contrast ratio ${cr.toFixed(2)} vs parent is below minimum ${min}.`,
            evidence,
          });
        }
      }
    }
  }
  return issues;
}

function findAliasCycle(
  tokens: Array<{ id: Id; alias: Id | null }>,
  startId: Id,
): boolean {
  const visited = new Set<string>();
  let current: Id | null = startId;
  while (current !== null) {
    const id: Id = current;
    if (visited.has(id.value)) return true;
    visited.add(id.value);
    const t = tokens.find((tk) => tk.id.value === id.value);
    current = t ? t.alias : null;
  }
  return false;
}

export function checkTokenValidity(
  document: Document,
  evidence: { revision: number; snapshotHash: string }
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const byId = new Map(document.tokens.map((t) => [t.id.value, t]));

  for (const token of document.tokens) {
    if (token.alias) {
      if (findAliasCycle(document.tokens, token.id)) {
        issues.push({
          ruleId: "TOKEN_ALIAS_CYCLE",
          severity: "error",
          tokenId: token.id,
          message: `Token alias cycle detected starting at ${token.id.value}.`,
          evidence,
        });
      }
      if (!byId.has(token.alias.value)) {
        issues.push({
          ruleId: "TOKEN_UNKNOWN_ALIAS",
          severity: "error",
          tokenId: token.id,
          message: `Token references unknown alias ${token.alias.value}.`,
          evidence,
        });
      }
    }
  }

  return issues;
}

export function checkDimensions(
  document: Document,
  evidence: { revision: number; snapshotHash: string }
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      const g = node.geometry;
      const checks: Array<[string, number]> = [
        ["x", g.x], ["y", g.y], ["width", g.width], ["height", g.height], ["rotation", g.rotation],
      ];
      for (const [field, value] of checks) {
        if (!Number.isFinite(value) || Math.abs(value) > 1_000_000_000) {
          issues.push({
            ruleId: "COORDINATE_OUT_OF_BOUNDS",
            severity: "error",
            nodeId: node.id,
            message: `${field} ${value} is out of bounds for node ${node.id.value}.`,
            evidence,
          });
        }
      }
      if (node.min[0] > node.max[0] || node.min[1] > node.max[1]) {
        issues.push({
          ruleId: "WIDTH_INVALID",
          severity: "error",
          nodeId: node.id,
          message: `min exceeds max for node ${node.id.value}.`,
          evidence,
        });
      }
      const gErr = validateLayoutInput(node.layout);
      if (gErr) {
        issues.push({
          ruleId: "WIDTH_INVALID",
          severity: "warning",
          nodeId: node.id,
          message: gErr,
          evidence,
        });
      }
      const sErr = validateSizingInput({ size_mode: node.size_mode, min: node.min, max: node.max }, node);
      if (sErr) {
        issues.push({
          ruleId: "WIDTH_INVALID",
          severity: "warning",
          nodeId: node.id,
          message: sErr,
          evidence,
        });
      }
    }
  }
  return issues;
}

export function auditDocument(
  document: Document,
  options: QualityOptions = {}
): QualityReport {
  const opts = { ...defaultOptions(), ...options };
  const evidence = makeEvidence({ revision: document.manifest.revision, document });
  const issues: QualityIssue[] = [];

  if (opts.includeLayout) {
    issues.push(...checkLayoutOverflow(document, evidence));
  }
  if (opts.includeContrast) {
    issues.push(...checkContrast(document, opts, evidence));
  }
  if (opts.includeTokens) {
    issues.push(...checkTokenValidity(document, evidence));
  }
  if (opts.includeDimensions) {
    issues.push(...checkDimensions(document, evidence));
  }

  const errors = issues.filter((i: QualityIssue) => i.severity === "error");
  return {
    documentId: document.manifest.document_id,
    revision: document.manifest.revision,
    ruleVersion: QUALITY_RULE_VERSION,
    generatedAt: new Date().toISOString(),
    issues,
    passed: errors.length === 0,
  };
}
