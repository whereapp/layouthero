// Endpoint security checker — M3-02.
// Validates endpoint URLs against allowed hosts, TLS requirements,
// auth schemes, and blocklist. No secrets are logged.

import type { EndpointConfig, EndpointCheckResult } from "./types";

function parseHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function isTls(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function matchesHost(host: string, allowed: string[]): boolean {
  return allowed.some((a) => {
    const pattern = a.startsWith("*.") ? a.slice(1) : a;
    return host === pattern || host.endsWith(`.${pattern}`);
  });
}

export function createEndpointChecker(defaultConfig?: Partial<EndpointConfig>): {
  check(url: string, config?: Partial<EndpointConfig>): EndpointCheckResult;
  register(endpoint: EndpointConfig): void;
  list(): EndpointConfig[];
  block(url: string, reason: string): void;
  unblock(url: string): void;
  isBlocked(url: string): boolean;
} {
  const endpoints = new Map<string, EndpointConfig>();

  function normalizeEndpoint(
    url: string,
    override?: Partial<EndpointConfig>,
  ): EndpointConfig {
    const base: EndpointConfig = {
      url,
      allowedHosts: [],
      requireTls: true,
      allowedAuthSchemes: ["bearer"],
      blocked: false,
      ...defaultConfig,
      ...override,
    };
    return base;
  }

  function check(url: string, config?: Partial<EndpointConfig>): EndpointCheckResult {
    const endpoint = normalizeEndpoint(url, config);
    const host = parseHost(url);

    if (!host) {
      return { allowed: false, reason: "Invalid endpoint URL", endpoint };
    }

    if (endpoint.blocked) {
      return {
        allowed: false,
        reason: `Endpoint blocked: ${endpoint.blockReason ?? "no reason given"}`,
        endpoint,
      };
    }

    if (endpoint.requireTls && !isTls(url)) {
      return { allowed: false, reason: "TLS is required for this endpoint", endpoint };
    }

    if (endpoint.allowedHosts.length > 0 && !matchesHost(host, endpoint.allowedHosts)) {
      return {
        allowed: false,
        reason: `Host "${host}" not in allowed hosts: ${endpoint.allowedHosts.join(", ")}`,
        endpoint,
      };
    }

    return { allowed: true, endpoint };
  }

  function register(endpoint: EndpointConfig): void {
    endpoints.set(endpoint.url, { ...endpoint });
  }

  function list(): EndpointConfig[] {
    return Array.from(endpoints.values());
  }

  function block(url: string, reason: string): void {
    const host = parseHost(url);
    if (!host) return;
    const existing = endpoints.get(url) || normalizeEndpoint(url);
    endpoints.set(url, { ...existing, blocked: true, blockReason: reason });
  }

  function unblock(url: string): void {
    const existing = endpoints.get(url);
    if (!existing) return;
    endpoints.set(url, { ...existing, blocked: false, blockReason: undefined });
  }

  function isBlocked(url: string): boolean {
    const existing = endpoints.get(url);
    return existing?.blocked ?? false;
  }

  return { check, register, list, block, unblock, isBlocked };
}

export function validateAuthScheme(
  scheme: string,
  allowed: string[],
): { ok: boolean; reason?: string } {
  const normalized = scheme.toLowerCase();
  if (!allowed.some((s) => s.toLowerCase() === normalized)) {
    return {
      ok: false,
      reason: `Auth scheme "${scheme}" not allowed. Allowed: ${allowed.join(", ")}`,
    };
  }
  return { ok: true };
}

export function isCredentialLeak(value: string): boolean {
  const patterns = [
    /\bsk-[A-Za-z0-9_-]{12,}\b/,
    /\bAIza[0-9A-Za-z_-]{20,}\b/,
    /\bghp_[0-9A-Za-z]{20,}\b/,
    /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}:[^\s@]+@/, // user:pass@host
  ];
  return patterns.some((p) => p.test(value));
}
