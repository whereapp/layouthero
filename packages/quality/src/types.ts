// Deterministic quality rules — M4-01.
// Overflow, token validity, contrast, widths — with rule IDs, severity, evidence (revision + snapshot hash).
// Pure functions: never mutate the document.
import { canonicalJson } from "@layouthero/core";
import type { Document, Id } from "@layouthero/core";

export type QualityRuleId =
  | "OVERFLOW_HORIZONTAL"
  | "OVERFLOW_VERTICAL"
  | "OVERFLOW_BOTH"
  | "FILL_IN_HUG_PARENT"
  | "INVALID_CONSTRAINT"
  | "CHILD_MIN_EXCEEDS_CONTAINER"
  | "PADDING_EXCEEDS_SIZE"
  | "CONTRAST_LOW"
  | "TOKEN_ALIAS_CYCLE"
  | "TOKEN_UNKNOWN_ALIAS"
  | "TOKEN_UNRESOLVED"
  | "MISSING_ASSET"
  | "TEXT_OVERLAP"
  | "TEXT_CLIPPED"
  | "COMPONENT_MISSING_STATES"
  | "KEYBOARD_PATH_MISSING"
  | "WIDTH_INVALID"
  | "COORDINATE_OUT_OF_BOUNDS";

export interface SafeFixPreview {
  description: string;
  safe: boolean;
  kind: "manual" | "patch";
}

export type QualitySeverity = "error" | "warning" | "info";

export interface IssueOverlap {
  node_ids: [Id, Id];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface QualityIssue {
  ruleId: QualityRuleId;
  severity: QualitySeverity;
  nodeId?: Id;
  nodeIds?: Id[];
  tokenId?: Id;
  message: string;
  fix?: SafeFixPreview;
  /** Intersection geometry for TEXT_OVERLAP issues. */
  overlap?: IssueOverlap;
  evidence: {
    revision: number;
    snapshotHash: string;
  };
}

export interface QualityReport {
  documentId: Id;
  revision: number;
  ruleVersion: string;
  generatedAt: string;
  issues: QualityIssue[];
  passed: boolean;
}

export interface RuleScopeFilter {
  /** When present, node rules only evaluate these node IDs. */
  nodeIds?: ReadonlySet<string>;
  /** When present, token rules only evaluate these token IDs. */
  tokenIds?: ReadonlySet<string>;
  /** When present, component rules only evaluate these component IDs. */
  componentIds?: ReadonlySet<string>;
}

export interface QualityOptions {
  contrastMinRatio?: number; // WCAG AA default 4.5
  maxContrastFailures?: number;
  includeContrast?: boolean;
  includeTokens?: boolean;
  includeLayout?: boolean;
  includeDimensions?: boolean;
  includeAssets?: boolean;
  includeTextChecks?: boolean;
  includeStates?: boolean;
  includeKeyboard?: boolean;
  /** Known asset hashes available in the project storage. Undefined skips MISSING_ASSET. */
  assetHashes?: string[];
}

export const QUALITY_RULE_VERSION = "1.0.0";

export function defaultOptions(): Required<Omit<QualityOptions, "assetHashes">> & {
  assetHashes?: string[];
} {
  return {
    contrastMinRatio: 4.5,
    maxContrastFailures: 0,
    includeContrast: true,
    includeTokens: true,
    includeLayout: true,
    includeDimensions: true,
    includeAssets: true,
    includeTextChecks: true,
    includeStates: true,
    includeKeyboard: true,
    assetHashes: undefined,
  };
}

export interface EvidenceInput {
  revision: number;
  document: Document;
}

export function makeEvidence(input: EvidenceInput): { revision: number; snapshotHash: string } {
  const hash = simpleHash(canonicalJson(input.document));
  return { revision: input.revision, snapshotHash: `sha1:${hash}` };
}

function simpleHash(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) - h + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(16).padStart(8, "0");
}

export function contrastFailSeverity(ratio: number, min: number): QualitySeverity {
  if (ratio < 3.0) return "error";
  if (ratio < min) return "warning";
  return "info";
}
