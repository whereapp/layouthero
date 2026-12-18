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
  | "WIDTH_INVALID"
  | "COORDINATE_OUT_OF_BOUNDS";

export type QualitySeverity = "error" | "warning" | "info";

export interface QualityIssue {
  ruleId: QualityRuleId;
  severity: QualitySeverity;
  nodeId?: Id;
  tokenId?: Id;
  message: string;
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

export interface QualityOptions {
  contrastMinRatio?: number; // WCAG AA default 4.5
  maxContrastFailures?: number;
  includeContrast?: boolean;
  includeTokens?: boolean;
  includeLayout?: boolean;
  includeDimensions?: boolean;
}

export const QUALITY_RULE_VERSION = "1.0.0";

export function defaultOptions(): Required<QualityOptions> {
  return {
    contrastMinRatio: 4.5,
    maxContrastFailures: 0,
    includeContrast: true,
    includeTokens: true,
    includeLayout: true,
    includeDimensions: true,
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
