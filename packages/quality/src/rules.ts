// Quality rule checks — M4-01.
// Pure checks over Document: layout overflow, contrast, token validity, dimensions.
import {
  analyzeNodeLayoutDiagnostics,
  validateLayoutInput,
  validateSizingInput,
  missingVariantCombinations,
  type Document,
  type Id,
  type Node,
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
  type RuleScopeFilter,
} from "./types";

export type { RuleScopeFilter };

const WHITE: ColorValue = { r: 255, g: 255, b: 255, a: 255 };

function inNodeScope(scope: RuleScopeFilter | undefined, id: string): boolean {
  return scope?.nodeIds === undefined || scope.nodeIds.has(id);
}

function inTokenScope(scope: RuleScopeFilter | undefined, id: string): boolean {
  return scope?.tokenIds === undefined || scope.tokenIds.has(id);
}

function inComponentScope(scope: RuleScopeFilter | undefined, id: string): boolean {
  return scope?.componentIds === undefined || scope.componentIds.has(id);
}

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
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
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
  options: Pick<Required<QualityOptions>, "contrastMinRatio" | "maxContrastFailures">,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const min = options.contrastMinRatio;
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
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
        if (!inNodeScope(scope, cNode.id.value)) continue;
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
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const byId = new Map(document.tokens.map((t) => [t.id.value, t]));

  for (const token of document.tokens) {
    if (!inTokenScope(scope, token.id.value)) continue;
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
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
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

function parentHasLayout(parent: Node | undefined): boolean {
  return Boolean(parent && parent.layout.kind !== "none");
}

export function checkUnresolvedBindings(
  document: Document,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const tokenIds = new Set(document.tokens.map((t) => t.id.value));
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
      const fill = node.token_bindings?.fill;
      if (fill && !tokenIds.has(fill.value)) {
        issues.push({
          ruleId: "TOKEN_UNRESOLVED",
          severity: "error",
          nodeId: node.id,
          tokenId: fill,
          message: `Token binding fill references unresolved token ${fill.value}.`,
          fix: { description: `Bind fill to an existing token or remove binding on ${node.id.value}.`, safe: true, kind: "manual" },
          evidence,
        });
      }
    }
  }
  return issues;
}

export function checkAssets(
  document: Document,
  options: { assetHashes?: string[] },
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  if (options.assetHashes === undefined) return [];
  const known = new Set(options.assetHashes);
  const issues: QualityIssue[] = [];
  const byAsset = new Map<string, Id[]>();
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
      if (!node.asset_ref) continue;
      if (known.has(node.asset_ref)) continue;
      const list = byAsset.get(node.asset_ref) ?? [];
      list.push(node.id);
      byAsset.set(node.asset_ref, list);
    }
  }
  for (const [assetRef, nodeIds] of byAsset) {
    issues.push({
      ruleId: "MISSING_ASSET",
      severity: "error",
      nodeIds,
      message: `Asset ${assetRef} is referenced by ${nodeIds.length} node(s) but missing from project storage.`,
      fix: { description: `Restore asset ${assetRef} or replace the reference.`, safe: true, kind: "manual" },
      evidence,
    });
  }
  return issues;
}

function boxesOverlap(a: Node, b: Node): boolean {
  const ax2 = a.geometry.x + a.geometry.width;
  const ay2 = a.geometry.y + a.geometry.height;
  const bx2 = b.geometry.x + b.geometry.width;
  const by2 = b.geometry.y + b.geometry.height;
  return a.geometry.x < bx2 && b.geometry.x < ax2 && a.geometry.y < by2 && b.geometry.y < ay2;
}

function overlapGeometry(a: Node, b: Node): { x: number; y: number; width: number; height: number } {
  const x1 = Math.max(a.geometry.x, b.geometry.x);
  const y1 = Math.max(a.geometry.y, b.geometry.y);
  const x2 = Math.min(a.geometry.x + a.geometry.width, b.geometry.x + b.geometry.width);
  const y2 = Math.min(a.geometry.y + a.geometry.height, b.geometry.y + b.geometry.height);
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
}

export function checkTextOverlapAndClip(
  document: Document,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const page of document.manifest.pages) {
    const byParent = new Map<string, Node[]>();
    for (const node of page.nodes) {
      const key = node.parent_id?.value ?? "root";
      const list = byParent.get(key) ?? [];
      list.push(node);
      byParent.set(key, list);
    }
    for (const [parentKey, siblings] of byParent) {
      const parent = parentKey === "root" ? undefined : page.nodes.find((n) => n.id.value === parentKey);
      for (let i = 0; i < siblings.length; i += 1) {
        const a = siblings[i]!;
        if (a.text) {
          for (let j = i + 1; j < siblings.length; j += 1) {
            const b = siblings[j]!;
            if (!b.text || !a.visible || !b.visible) continue;
            if (!inNodeScope(scope, a.id.value) || !inNodeScope(scope, b.id.value)) continue;
            if (boxesOverlap(a, b)) {
              const overlap = overlapGeometry(a, b);
              issues.push({
                ruleId: "TEXT_OVERLAP",
                severity: "error",
                nodeIds: [a.id, b.id],
                message: `Text nodes ${a.id.value} and ${b.id.value} overlap in frame ${parentKey}.`,
                overlap: { node_ids: [a.id, b.id], ...overlap },
                fix: { description: "Increase spacing or resize the text frame.", safe: true, kind: "manual" },
                evidence,
              });
            }
          }
        }
        if (!inNodeScope(scope, a.id.value)) continue;
        if (parent && parentHasLayout(parent)) {
          const p = parent.geometry;
          const g = a.geometry;
          const clipped =
            g.x < p.x || g.y < p.y || g.x + g.width > p.x + p.width || g.y + g.height > p.y + p.height;
          if (clipped) {
            issues.push({
              ruleId: "TEXT_CLIPPED",
              severity: "warning",
              nodeId: a.id,
              message: `Node ${a.id.value} extends beyond parent ${parent.id.value} bounds.`,
              fix: { description: "Use fill sizing or reduce the child size.", safe: true, kind: "manual" },
              evidence,
            });
          }
        }
      }
    }
  }
  return issues;
}

export function checkMissingStates(
  document: Document,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  for (const component of document.components) {
    if (!inComponentScope(scope, component.id.value)) continue;
    if (!component.variant_axes || component.variant_axes.length === 0) continue;
    const missing = missingVariantCombinations(component);
    if (missing.length > 0) {
      issues.push({
        ruleId: "COMPONENT_MISSING_STATES",
        severity: "warning",
        nodeId: component.id,
        message: `Component ${component.id.value} is missing ${missing.length} variant combination(s).`,
        fix: { description: "Generate missing variant combinations in the component library.", safe: true, kind: "manual" },
        evidence,
      });
    }
  }
  return issues;
}

export function checkKeyboardPath(
  document: Document,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const interactive = new Set(["button", "link", "textbox", "checkbox"]);
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (!inNodeScope(scope, node.id.value)) continue;
      if (!node.semantic_role || !interactive.has(node.semantic_role)) continue;
      const name = node.text && "characters" in node.text ? node.text.characters : node.name;
      if (!name || name.trim().length === 0) {
        issues.push({
          ruleId: "KEYBOARD_PATH_MISSING",
          severity: "error",
          nodeId: node.id,
          message: `Interactive node ${node.id.value} (${node.semantic_role}) has no accessible name for keyboard path.`,
          fix: { description: "Add visible text or an accessible name.", safe: true, kind: "manual" },
          evidence,
        });
      }
    }
  }
  return issues;
}

export interface DismissalRecord {
  ruleId: QualityRuleId;
  nodeKey: string;
  reason: string;
  actor: string;
  dismissedAt: string;
  snapshotHash: string;
  revision: number;
}

export class QualityDismissalRegistry {
  private records = new Map<string, DismissalRecord>();

  dismiss(issue: QualityIssue, reason: string, actor: string): DismissalRecord {
    const nodeKey = issue.nodeId?.value ?? issue.nodeIds?.map((id) => id.value).join(",") ?? issue.tokenId?.value ?? "document";
    const record: DismissalRecord = {
      ruleId: issue.ruleId,
      nodeKey,
      reason,
      actor,
      dismissedAt: new Date().toISOString(),
      snapshotHash: issue.evidence.snapshotHash,
      revision: issue.evidence.revision,
    };
    this.records.set(`${issue.ruleId}:${nodeKey}`, record);
    return record;
  }

  list(): DismissalRecord[] {
    return Array.from(this.records.values());
  }

  isDismissed(issue: QualityIssue): boolean {
    const nodeKey = issue.nodeId?.value ?? issue.nodeIds?.map((id) => id.value).join(",") ?? issue.tokenId?.value ?? "document";
    const record = this.records.get(`${issue.ruleId}:${nodeKey}`);
    return Boolean(record && record.snapshotHash === issue.evidence.snapshotHash);
  }

  clear(): void {
    this.records.clear();
  }
}

function collectAuditIssues(
  document: Document,
  opts: ReturnType<typeof defaultOptions>,
  evidence: { revision: number; snapshotHash: string },
  scope?: RuleScopeFilter
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  if (opts.includeLayout) {
    issues.push(...checkLayoutOverflow(document, evidence, scope));
  }
  if (opts.includeContrast) {
    issues.push(...checkContrast(document, opts, evidence, scope));
  }
  if (opts.includeTokens) {
    issues.push(...checkTokenValidity(document, evidence, scope));
  }
  if (opts.includeDimensions) {
    issues.push(...checkDimensions(document, evidence, scope));
  }
  if (opts.includeTokens) {
    issues.push(...checkUnresolvedBindings(document, evidence, scope));
  }
  if (opts.includeAssets) {
    issues.push(...checkAssets(document, opts, evidence, scope));
  }
  if (opts.includeTextChecks) {
    issues.push(...checkTextOverlapAndClip(document, evidence, scope));
  }
  if (opts.includeStates) {
    issues.push(...checkMissingStates(document, evidence, scope));
  }
  if (opts.includeKeyboard) {
    issues.push(...checkKeyboardPath(document, evidence, scope));
  }
  return issues;
}

export function auditDocument(
  document: Document,
  options: QualityOptions = {}
): QualityReport {
  const opts = { ...defaultOptions(), ...options };
  const evidence = makeEvidence({ revision: document.manifest.revision, document });
  const issues = collectAuditIssues(document, opts, evidence);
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

/** Run only the rules relevant to a scope of changed frames and dependencies. */
export function auditDocumentScoped(
  document: Document,
  options: QualityOptions = {},
  scope?: RuleScopeFilter
): QualityReport {
  const opts = { ...defaultOptions(), ...options };
  const evidence = makeEvidence({ revision: document.manifest.revision, document });
  const issues = collectAuditIssues(document, opts, evidence, scope);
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
