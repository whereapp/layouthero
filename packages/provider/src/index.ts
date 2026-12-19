// Public exports for @layouthero/provider — M3-01.

export type {
  ProviderId,
  ProviderName,
  ProviderKind,
  ProviderCapability,
  ProviderConfig,
  StreamEvent,
  StreamHandler,
  CancelToken,
  ProviderErrorInfo,
  ProviderContext,
  ProviderReadInput,
  ProviderReadOutput,
  ProviderImageInput,
  ProviderProposeInput,
  ProviderProposeOutput,
  ProviderApplyInput,
  ProviderApplyOutput,
  ProviderRenderInput,
  ProviderRenderOutput,
  ProviderCapabilitiesOutput,
  Provider,
  CreateProviderOptions,
  CreateProviderResult,
} from "./types";

export { ProviderError, isProviderError, normalizeError, PROVIDER_ERROR_CODES, ProviderErrorCode } from "./errors";
export type { ProviderErrorInfo as NormalizedProviderErrorInfo } from "./errors";

export { createCancelToken, throwIfCancelled, withCancel } from "./cancel";
export type { CancelToken as CancelTokenType } from "./cancel";

export type { StreamEventType } from "./stream";
export {
  createStreamEvent,
  startStreamEvent,
  chunkStreamEvent,
  toolCallStreamEvent,
  toolResultStreamEvent,
  progressStreamEvent,
  errorStreamEvent,
  doneStreamEvent,
  cancelledStreamEvent,
  normalizeStream,
  collectStream,
} from "./stream";

export { MockProvider, createMockProvider, createDefaultMockConfig } from "./mock";

export type { RegisteredProvider, ProviderRegistryOptions } from "./registry";
export { ProviderRegistry } from "./registry";

export type { ConnectionTestResult } from "./connection";
export { testConnection, testRegistryConnections, isOffline } from "./connection";

export { createHttpAdapter, createHttpProvider } from "./adapter";

export type {
  ProviderEndpointConsent,
  EndpointConsentState,
  ProviderBrokerOptions,
  BrokerProviderInfo,
  BrokerCallResult,
} from "./broker";
export { ProviderBroker, createBrokerCallResult, createBrokerError } from "./broker";

export { redactSecrets, redactSecretString, isSecretKey } from "./redact";

export type {
  CostToolName,
  JobCostInput,
  JobCostRecord,
  CostTotals,
  JobCostSnapshot,
} from "./cost";
export { JobCostMeter, estimatePayloadBytes, MAX_JOB_RECORDS } from "./cost";

export type {
  CrashConsentState,
  CrashInput,
  CrashReport,
  CrashCaptureContext,
  CrashReportBuilderOptions,
  CrashTransport,
  CrashSendResult,
  CrashReportBuilder,
} from "./crashReport";
export { CRASH_REPORT_SCOPE, redactCrashText, createCrashReportBuilder } from "./crashReport";

export type {
  IncidentRiskClass,
  IncidentDecision,
  IncidentRevoker,
  IncidentDrillOptions,
  IncidentDrillInput,
  IncidentDrillResult,
} from "./incident";
export { redactPublicDescription, runIncidentDrill } from "./incident";

export type {
  ConnectionAction,
  ConnectionOutcome,
  ConnectionLogEntry,
  ConnectionLogSnapshot,
} from "./connection-log";
export { ProviderConnectionLog } from "./connection-log";

export type {
  LocalModelDeclaredCapabilities,
  LocalModelProfile,
  LocalModelCapabilities,
  LocalEndpointValidation,
  DetectLocalCapabilitiesOptions,
  LocalModelProviderOptions,
  LocalModelConnection,
  ConnectLocalModelOptions,
  LocalCloudFallback,
  CloudFallbackState,
  CloudFallbackConsent,
  CloudFallbackStatus,
  LocalTaskOutcome,
  LocalModelGatewayOptions,
} from "./local";
export {
  validateLocalEndpoint,
  capabilitiesSupportImages,
  assertInputCapability,
  detectLocalModelCapabilities,
  LocalModelProvider,
  connectLocalModel,
  createDeclaredLocalModelProvider,
  LocalModelGateway,
  createLocalModelGateway,
} from "./local";

export type {
  PriceRate,
  ModelPriceEntry,
  PriceTable,
  CreatePriceTableInput,
  TaskUsageCounts,
  TaskUsageResponse,
  CostLineKind,
  TaskCostLine,
  TaskCostResponseReport,
  UnknownRateEntry,
  TaskCostReport,
} from "./pricing";
export { createPriceTable, computeTaskCost } from "./pricing";

export type {
  ModelAttemptStatus,
  ComparisonModelSpec,
  FreezeComparisonPlanInput,
  FrozenComparisonPlan,
  ModelAttemptRecord,
  ModelComparisonMetrics,
  ModelComparisonRow,
  ModelComparisonReport,
  FreezePlanOutcome,
  ModelComparisonOutcome,
} from "./modelComparison";
export { freezeComparisonPlan, compareModels } from "./modelComparison";
