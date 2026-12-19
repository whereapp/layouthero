// Public barrel exports — @layouthero/proposal (M3-05).
export type {
  Proposal,
  ProposalStatus,
  ProposalDiff,
  ProposalPreview,
  StaleConflict,
  ProposalEngineOptions,
  ProposalResult,
  ApplyDecision,
  UndoDecision,
} from "./types";
export { ProposalEngine } from "./apply";
export { computeProposalDiff } from "./diff";
export type {
  BranchStatus,
  DirectionRequirementLink,
  ExplorationDirectionInput,
  ExplorationBoardOptions,
  ExplorationBranch,
  ExplorationError,
  ExplorationResult,
  AlignmentKind,
  ChangeStatusCell,
  IdAlignment,
  RequirementAlignment,
  ComparisonException,
  PairwiseComparison,
  BranchSummary,
  ExplorationComparison,
  MergeSelectionPart,
  MergeConflict,
  MergeOverlap,
  MergePreview,
  MergeResult,
  BaseSnapshot,
} from "./exploration";
export { ExplorationBoard } from "./exploration";

export type {
  DirectionBudget,
  DirectionGeneratorContext,
  GeneratedDirection,
  ParallelDirectionTask,
  ParallelDirectionsOptions,
  DirectionFailure,
  ParallelBranchSummary,
  ParallelDirectionsResult,
  ParallelDirectionsOutcome,
} from "./parallel-directions";
export { generateParallelDirections } from "./parallel-directions";

export type {
  SupportedSchemaVersion,
  OperationKind,
  OperationValidationLimits,
  OperationValidationIssue,
  OperationValidationOptions,
  OperationValidationResult,
} from "./operation-validation";
export {
  OPERATION_COMMAND_SCHEMA_VERSION,
  OPERATION_COMMAND_LIST,
  DEFAULT_OPERATION_VALIDATION_LIMITS,
  validateOperationBatch,
} from "./operation-validation";

export type {
  DependencyObjectKind,
  ExistingIds,
  NormalizedExistingIds,
  DependencyRequirement,
  ProposalGraphNode,
  ProposalGraphEdge,
  ProposalDependencyGraph,
  MissingDependency,
  DependencyGraphErrorCode,
  BuildDependencyGraphResult,
  UnavailableOperation,
  SelectionEvaluation,
} from "./dependency-graph";
export {
  collectExistingIds,
  buildProposalDependencyGraph,
  evaluateProposalSelection,
} from "./dependency-graph";

export type {
  AgentTool,
  AgentArea,
  SharedBudgetOptions,
  BudgetReserveInput,
  BudgetReservationEntry,
  SharedBudgetReport,
  BudgetReserveOutcome,
  AgentGeneratedDirection,
  AgentExecutionContext,
  AgentTask,
  MultiAgentOptions,
  AgentScope,
  AgentRunOutcome,
  AgentFieldValue,
  AgentFieldConflict,
  ResolvedAgentFieldConflict,
  AgentBranchSummary,
  MultiAgentRunReport,
  MultiAgentRunOutcome,
  ApplyResolvedOptions,
  ApplyResolvedResult,
  ApplyResolvedOutcome,
} from "./multi-agent";
export {
  SharedBudgetLedger,
  MultiAgentCoordinator,
  MULTI_AGENT_TOOLS,
} from "./multi-agent";
