// Public barrel exports — @layouthero/mcp-client (M3-08).
export type {
  McpClientTransport,
  McpClientOptions,
  McpClient,
  Connection,
  SsrfPolicy,
  ConnectionRegistry,
} from "./types";
export { McpClientImpl } from "./client";
export { ConnectionRegistryImpl, createConnectionRegistry } from "./registry";
export type {
  ExternalClientInfo,
  ExternalScenarioScope,
  ExternalConsentRequest,
  ExternalConsentDecision,
  ExternalConsentHandler,
  ExternalScenarioPhase,
  ExternalScenarioStep,
  ExternalScenarioResult,
  ExternalScenarioTranscript,
  ExternalClientScenarioOptions,
} from "./external-client-scenario";
export {
  EXTERNAL_CLIENT_INFO,
  runExternalClientScenario,
} from "./external-client-scenario";
