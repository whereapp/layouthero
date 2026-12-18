// Public API for @layouthero/quality — M4-01 deterministic quality rules.
export type {
  QualityRuleId,
  QualitySeverity,
  QualityIssue,
  QualityReport,
  QualityOptions,
  EvidenceInput,
} from "./types";
export {
  QUALITY_RULE_VERSION,
  defaultOptions,
  makeEvidence,
  contrastFailSeverity,
} from "./types";
export {
  checkLayoutOverflow,
  checkContrast,
  checkTokenValidity,
  checkDimensions,
  auditDocument,
} from "./rules";
