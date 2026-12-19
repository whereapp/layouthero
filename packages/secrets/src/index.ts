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
  isMetadataHost,
  isPrivateNetworkHost,
} from "./endpoint";

export type { ServiceProfile, RedirectDecision, ServiceAccessGateway } from "./serviceAccess";
export { createServiceAccessGateway } from "./serviceAccess";

export type { SecretFinding, ReleaseScanResult } from "./releaseScan";
export { scanArtifact, scanReleaseArtifacts } from "./releaseScan";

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
