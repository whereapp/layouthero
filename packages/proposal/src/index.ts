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
