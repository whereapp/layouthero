// Public barrel exports — @layouthero/permissions (M3-06).
export type {
  PermissionScope,
  Role,
  PermissionDecision,
  PermissionGrant,
  AuditEntry,
  OneUseApproval,
  OneUseApprovalOptions,
  PermissionManager,
  PermissionManagerOptions,
} from "./types";
export { ROLE_SCOPES } from "./types";
export { PermissionManagerImpl, createPermissionManager } from "./manager";
export type {
  AdversarialCode,
  AdversarialRequest,
  AdversarialResult,
  AdversarialGuardOptions,
  UntrustedScanResult,
} from "./adversarial";
export {
  AdversarialGuard,
  createAdversarialGuard,
  redactAuditMetadata,
  redactAuditString,
  redactAuditValue,
  scanUntrustedInput,
  checkPathWithinRoots,
  checkNetworkTarget,
} from "./adversarial";
export type {
  CollaborationErrorCode,
  FailureResult,
  CollaborationResult,
  ConflictResolution,
  PresenceStatus,
  EditOperation,
  EditRequest,
  SubmitEditSuccess,
  PendingChangeStatus,
  PendingChange,
  ReplayOutcome,
  SessionInfo,
  PresenceCursor,
  PresenceEntry,
  PresenceUpdate,
  RoomEventKind,
  RoomEvent,
  DocumentHistoryEntry,
  CommentAnchor,
  CommentHistoryAction,
  CommentHistoryEntry,
  CommentRecord,
  ProcessedOperation,
  SnapshotMember,
  SnapshotSession,
  CollaborationSnapshot,
  CollaborationHubOptions,
} from "./collaboration";
export { CollaborationHub, createCollaborationHub } from "./collaboration";
export type {
  ContributionGrant,
  RightsVerification,
  ContributionRecord,
  ContributionClassification,
  PublicConsentRow,
  ContributionRightsStore,
} from "./contributions";
export {
  classifyContribution,
  buildPublicConsentMatrix,
  createContributionRightsStore,
} from "./contributions";
