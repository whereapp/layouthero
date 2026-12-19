// Public exports for @layouthero/secrets — M3-02.

export type {
  SecretScope,
  SecretKind,
  SecretEntry,
  SecretDraft,
  SecretResult,
  SecretStore,
  SecretErrorCode,
  SecretError,
  EndpointConfig,
  EndpointCheckResult,
  RevocationEntry,
} from "./types";
export type { RevocationPolicy } from "./revocation";

export { createEncryptedSecretStore } from "./store";

export {
  createEndpointChecker,
  validateAuthScheme,
  isCredentialLeak,
} from "./endpoint";

export { RevocationManager, createRevocationManager } from "./revocation";

export type {
  DataFlowCategory,
  DataFlowRecord,
  FlowShareDecision,
  DataFlowGate,
} from "./dataFlows";
export {
  validateFlowRecord,
  defaultDataFlowRegister,
  createDataFlowGate,
} from "./dataFlows";
