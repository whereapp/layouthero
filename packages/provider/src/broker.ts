// Provider broker — C3-01.
// Central registry for provider parity: mock + live endpoints with typed
// capabilities, custom-endpoint consent, rate limiting, timeout handling,
// offline handling and secret redaction. No secrets are ever logged or stored
// in plaintext by this module.

import {
  type Provider,
  type ProviderConfig,
  type ProviderCapability,
  type ProviderReadInput,
  type ProviderReadOutput,
  type ProviderProposeInput,
  type ProviderProposeOutput,
  type ProviderApplyInput,
  type ProviderApplyOutput,
  type ProviderRenderInput,
  type ProviderRenderOutput,
  type ProviderErrorInfo,
} from "./types";
import { ProviderError, ProviderErrorCode } from "./errors";
import { ProviderRegistry } from "./registry";
import type { CancelToken } from "./cancel";
import { isOffline } from "./connection";

export type EndpointConsentState = "pending" | "granted" | "revoked";

export interface ProviderEndpointConsent {
  endpoint: string;
  state: EndpointConsentState;
  consentedAt?: string;
  revokedAt?: string;
  consentedBy?: string;
}

export interface ProviderBrokerOptions {
  /** Maximum calls per minute per provider (0 = unlimited). */
  rateLimitPerMinute?: number;
  /** Whether offline handling is enabled. Default true. */
  enableOfflineHandling?: boolean;
}

/** Token-bucket style rate limiter (simple counter per minute window). */
class RateLimiter {
  private limit: number;
  private calls: Array<{ timestamp: number }> = [];

  constructor(limit: number) {
    this.limit = limit;
  }

  /** Returns true if the call is allowed, false if rate-limited. */
  allow(): boolean {
    if (this.limit <= 0) return true;
    const now = Date.now();
    const windowStart = now - 60000;
    this.calls = this.calls.filter((c) => c.timestamp > windowStart);
    if (this.calls.length >= this.limit) return false;
    this.calls.push({ timestamp: now });
    return true;
  }

  /** Remaining calls in the current window. */
  remaining(): number {
    if (this.limit <= 0) return Infinity;
    const now = Date.now();
    const windowStart = now - 60000;
    this.calls = this.calls.filter((c) => c.timestamp > windowStart);
    return Math.max(0, this.limit - this.calls.length);
  }
}

interface BrokerProviderEntry {
  config: ProviderConfig;
  provider: Provider;
  rateLimiter?: RateLimiter;
  consent?: ProviderEndpointConsent;
}

export interface BrokerProviderInfo {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  capabilities: ProviderCapability;
  hasConsent: boolean;
  rateLimitPerMinute?: number;
  rateRemaining?: number;
}

export type BrokerCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ProviderErrorInfo };

export function createBrokerCallResult<T>(data: T): BrokerCallResult<T> {
  return { ok: true, data };
}

export function createBrokerError(error: ProviderErrorInfo): BrokerCallResult<never> {
  return { ok: false, error };
}

export class ProviderBroker {
  private registry: ProviderRegistry;
  private entries = new Map<string, BrokerProviderEntry>();
  private consents = new Map<string, ProviderEndpointConsent>();
  private defaultRateLimitPerMinute: number;
  private enableOfflineHandling: boolean;

  constructor(options: ProviderBrokerOptions = {}) {
    this.registry = new ProviderRegistry({ strict: true });
    this.defaultRateLimitPerMinute = options.rateLimitPerMinute ?? 0;
    this.enableOfflineHandling = options.enableOfflineHandling ?? true;
  }

  /** Register a provider with the broker. Returns false if id already exists. */
  registerProvider(config: ProviderConfig, provider: Provider): { ok: true } | { ok: false; error: ProviderErrorInfo } {
    if (this.entries.has(config.id)) {
      return createBrokerError({
        code: ProviderErrorCode.PROVIDER_NOT_FOUND,
        message: `Provider "${config.id}" is already registered.`,
        retryable: false,
      });
    }

    const entry: BrokerProviderEntry = {
      config: { ...config },
      provider,
    };

    if (this.defaultRateLimitPerMinute > 0) {
      entry.rateLimiter = new RateLimiter(this.defaultRateLimitPerMinute);
    }

    // Remote endpoints require explicit consent before they can be used.
    if (config.kind === "remote" || config.kind === "native") {
      entry.consent = {
        endpoint: config.endpoint ?? "",
        state: "pending",
      };
      this.consents.set(config.endpoint ?? config.id, entry.consent);
    }

    this.entries.set(config.id, entry);
    const regResult = this.registry.register({ ...config }, provider);
    if (!regResult.ok) {
      this.entries.delete(config.id);
      return createBrokerError({ ...regResult.error, retryable: false });
    }

    return { ok: true };
  }

  /** Request consent for a custom endpoint. Returns the consent record. */
  requestCustomEndpointConsent(endpoint: string, consentedBy: string): ProviderEndpointConsent {
    const existing = this.consents.get(endpoint);
    if (existing && existing.state === "granted") {
      return { ...existing };
    }

    const consent: ProviderEndpointConsent = {
      endpoint,
      state: "granted",
      consentedAt: new Date().toISOString(),
      consentedBy,
    };
    this.consents.set(endpoint, consent);

    // Update any provider entries pointing at this endpoint.
    for (const entry of this.entries.values()) {
      if (entry.config.endpoint === endpoint) {
        entry.consent = { ...consent };
      }
    }

    return consent;
  }

  /** Check whether a provider/endpoint has been granted consent. */
  hasConsent(idOrEndpoint: string): boolean {
    const entry = this.entries.get(idOrEndpoint);
    if (entry?.consent) {
      return entry.consent.state === "granted";
    }
    const consent = this.consents.get(idOrEndpoint);
    return consent ? consent.state === "granted" : false;
  }

  /** Revoke consent for an endpoint. */
  revokeConsent(idOrEndpoint: string): boolean {
    let found = false;
    const consent = this.consents.get(idOrEndpoint);
    if (consent) {
      consent.state = "revoked";
      consent.revokedAt = new Date().toISOString();
      found = true;
    }
    for (const entry of this.entries.values()) {
      if (entry.config.endpoint === idOrEndpoint || entry.config.id === idOrEndpoint) {
        if (entry.consent) {
          entry.consent.state = "revoked";
          entry.consent.revokedAt = new Date().toISOString();
        }
        found = true;
      }
    }
    return found;
  }

  /** Get a provider by id, enforcing consent and enabled state. */
  getProvider(id: string): Provider {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new ProviderError(ProviderErrorCode.PROVIDER_NOT_FOUND, `Provider "${id}" is not registered.`);
    }
    if (!entry.config.enabled) {
      throw new ProviderError(ProviderErrorCode.PROVIDER_DISABLED, `Provider "${id}" is disabled.`);
    }
    if (entry.consent && entry.consent.state !== "granted") {
      throw new ProviderError(
        ProviderErrorCode.AUTHENTICATION_REQUIRED,
        `Provider "${id}" requires endpoint consent before use.`,
      );
    }
    return entry.provider;
  }

  /** List all registered providers with info. */
  listProviders(): BrokerProviderInfo[] {
    return Array.from(this.entries.values()).map((entry) => ({
      id: entry.config.id,
      name: entry.config.name,
      kind: entry.config.kind,
      enabled: entry.config.enabled,
      capabilities: entry.provider.getCapabilities(),
      hasConsent: !entry.consent || entry.consent.state === "granted",
      rateLimitPerMinute: entry.rateLimiter ? this.defaultRateLimitPerMinute : undefined,
      rateRemaining: entry.rateLimiter ? entry.rateLimiter.remaining() : undefined,
    }));
  }

  /** List only enabled providers with granted consent. */
  listUsableProviders(): BrokerProviderInfo[] {
    return this.listProviders().filter((p) => p.enabled && p.hasConsent);
  }

  /** Get capabilities for a provider. */
  getCapabilities(id: string): ProviderCapability {
    return this.getProvider(id).getCapabilities();
  }

  /** Check offline state. */
  isOffline(): boolean {
    return this.enableOfflineHandling && isOffline();
  }

  /** Enforce offline handling: throws ENDPOINT_UNREACHABLE when offline. */
  private enforceOffline(id: string): void {
    if (this.enableOfflineHandling && isOffline()) {
      throw new ProviderError(ProviderErrorCode.ENDPOINT_UNREACHABLE, `Device is offline; provider "${id}" call skipped.`);
    }
  }

  /** Enforce rate limiting. Returns false if rate-limited. */
  private enforceRateLimit(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry?.rateLimiter) return true;
    return entry.rateLimiter.allow();
  }

  /** Read with consent, offline, and rate-limit checks. */
  async read(id: string, input: ProviderReadInput): Promise<BrokerCallResult<ProviderReadOutput>> {
    try {
      const provider = this.getProvider(id);
      this.enforceOffline(id);
      if (!this.enforceRateLimit(id)) {
        return createBrokerError({
          code: ProviderErrorCode.REQUEST_TIMEOUT,
          message: `Provider "${id}" is rate-limited.`,
          retryable: true,
        });
      }
      const data = await provider.read(input, undefined);
      return createBrokerCallResult(data);
    } catch (cause) {
      return createBrokerError(normalizeProviderError(cause));
    }
  }

  /** Propose with consent, offline, and rate-limit checks. */
  async propose(id: string, input: ProviderProposeInput): Promise<BrokerCallResult<ProviderProposeOutput>> {
    try {
      const provider = this.getProvider(id);
      this.enforceOffline(id);
      if (!this.enforceRateLimit(id)) {
        return createBrokerError({
          code: ProviderErrorCode.REQUEST_TIMEOUT,
          message: `Provider "${id}" is rate-limited.`,
          retryable: true,
        });
      }
      const data = await provider.propose(input, undefined);
      return createBrokerCallResult(data);
    } catch (cause) {
      return createBrokerError(normalizeProviderError(cause));
    }
  }

  /** Apply with consent, offline, and rate-limit checks. */
  async apply(id: string, input: ProviderApplyInput): Promise<BrokerCallResult<ProviderApplyOutput>> {
    try {
      const provider = this.getProvider(id);
      this.enforceOffline(id);
      if (!this.enforceRateLimit(id)) {
        return createBrokerError({
          code: ProviderErrorCode.REQUEST_TIMEOUT,
          message: `Provider "${id}" is rate-limited.`,
          retryable: true,
        });
      }
      const data = await provider.apply(input, undefined);
      return createBrokerCallResult(data);
    } catch (cause) {
      return createBrokerError(normalizeProviderError(cause));
    }
  }

  /** Render with consent, offline, and rate-limit checks. */
  async render(id: string, input: ProviderRenderInput): Promise<BrokerCallResult<ProviderRenderOutput>> {
    try {
      const provider = this.getProvider(id);
      this.enforceOffline(id);
      if (!this.enforceRateLimit(id)) {
        return createBrokerError({
          code: ProviderErrorCode.REQUEST_TIMEOUT,
          message: `Provider "${id}" is rate-limited.`,
          retryable: true,
        });
      }
      const data = await provider.render(input, undefined);
      return createBrokerCallResult(data);
    } catch (cause) {
      return createBrokerError(normalizeProviderError(cause));
    }
  }

  /** Cancel an in-flight operation for a provider. */
  cancel(id: string, signal: CancelToken): void {
    const provider = this.getProvider(id);
    provider.cancel(signal);
  }

  /** Enable or disable a provider. */
  setEnabled(id: string, enabled: boolean): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    entry.config.enabled = enabled;
    return true;
  }

  /** Redact secret-like values from an object for safe logging/diagnostics. */
  static redactSecrets(value: unknown): unknown {
    if (value === null || value === undefined) return value;
    if (typeof value === "string") {
      return redactSecretString(value);
    }
    if (Array.isArray(value)) {
      return value.map((v) => ProviderBroker.redactSecrets(v));
    }
    if (typeof value === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
        if (isSecretKey(key)) {
          result[key] = "[REDACTED]";
        } else {
          result[key] = ProviderBroker.redactSecrets(val);
        }
      }
      return result;
    }
    return value;
  }

  /** Create a broker with sensible defaults. */
  static create(options?: ProviderBrokerOptions): ProviderBroker {
    return new ProviderBroker(options);
  }
}

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.includes("secret") ||
    lower.includes("token") ||
    lower.includes("api_key") ||
    lower.includes("apikey") ||
    lower.includes("password") ||
    lower.includes("credential") ||
    lower.includes("private_key") ||
    lower.includes("auth")
  );
}

function redactSecretString(value: string): string {
  const secretPatterns = [
    /\bsk-[A-Za-z0-9_-]{12,}\b/g,
    /\bAIza[0-9A-Za-z_-]{20,}\b/g,
    /\bghp_[0-9A-Za-z]{20,}\b/g,
    /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
  ];
  let redacted = value;
  for (const pattern of secretPatterns) {
    redacted = redacted.replace(pattern, "[REDACTED]");
  }
  return redacted;
}

function normalizeProviderError(cause: unknown): ProviderErrorInfo {
  if (cause instanceof ProviderError) {
    return cause.toInfo();
  }
  if (cause instanceof Error) {
    return {
      code: ProviderErrorCode.UNKNOWN_ERROR,
      message: cause.message,
      retryable: true,
      details: { original: cause.constructor.name },
    };
  }
  return {
    code: ProviderErrorCode.UNKNOWN_ERROR,
    message: String(cause),
    retryable: true,
  };
}
