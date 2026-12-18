// Public barrel exports — @layouthero/proposal (M3-05).
export type {
  Proposal,
  ProposalStatus,
  ProposalDiff,
  StaleConflict,
  ProposalEngineOptions,
  ProposalResult,
  ApplyDecision,
  UndoDecision,
} from "./types";
export { ProposalEngine } from "./apply";
export { computeProposalDiff } from "./diff";
