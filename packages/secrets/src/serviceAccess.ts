// Service access gateway — SE11 (M5-03).
// Per-client profiles restrict connection targets; every redirect hop is
// re-checked against the profile (address changes cannot smuggle requests out
// of scope). Out-of-scope redirects halt request data and strip Authorization
// headers. Revoking a client ends its session. Reuses the endpoint checker;
// no network is performed here.

import { createEndpointChecker } from "./endpoint";
import type { EndpointCheckResult } from "./types";

export interface ServiceProfile {
  clientId: string;
  /** Hosts this client may connect to (exact or *.suffix patterns). */
  allowedHosts: string[];
  /** TLS requirement; local model profiles may set false. */
  requireTls?: boolean;
  /** Explicit opt-in for private/local addresses (local model profiles). */
  allowPrivateNetwork?: boolean;
  /** Optional local model endpoint, allowed only for this profile. */
  localModelUrl?: string;
}

export interface RedirectDecision {
  allowed: boolean;
  reason: string;
  /** Out-of-scope redirects must strip Authorization headers. */
  stripAuthorization: boolean;
  /** Out-of-scope redirects must halt the request body/data. */
  haltData: boolean;
}

export interface ServiceAccessGateway {
  startSession(clientId: string): { ok: boolean; reason?: string };
  isActive(clientId: string): boolean;
  authorize(clientId: string, url: string): EndpointCheckResult & { reason?: string };
  /** Re-check a redirect target; denial halts data and strips auth headers. */
  authorizeRedirect(clientId: string, fromUrl: string, toUrl: string): RedirectDecision;
  /** Revocation ends the session immediately. */
  revokeClient(clientId: string): void;
  profiles(): ServiceProfile[];
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export function createServiceAccessGateway(initialProfiles: ServiceProfile[]): ServiceAccessGateway {
  const profiles = new Map<string, ServiceProfile>();
  const sessions = new Map<string, ReturnType<typeof createEndpointChecker>>();
  for (const profile of initialProfiles) profiles.set(profile.clientId, { ...profile });

  function checkerFor(profile: ServiceProfile) {
    const allowedHosts = [...profile.allowedHosts];
    if (profile.localModelUrl) {
      const host = hostOf(profile.localModelUrl);
      if (host && !allowedHosts.includes(host)) allowedHosts.push(host);
    }
    return createEndpointChecker({
      requireTls: profile.requireTls ?? true,
      allowPrivateNetwork: profile.allowPrivateNetwork ?? false,
      allowedHosts,
    });
  }

  function deny(reason: string): EndpointCheckResult & { reason?: string } {
    return {
      allowed: false,
      reason,
      endpoint: {
        url: "",
        allowedHosts: [],
        requireTls: true,
        allowedAuthSchemes: [],
        blocked: false,
      },
    };
  }

  return {
    startSession(clientId) {
      const profile = profiles.get(clientId);
      if (!profile) return { ok: false, reason: `unknown client '${clientId}'` };
      sessions.set(clientId, checkerFor(profile));
      return { ok: true };
    },
    isActive(clientId) {
      return sessions.has(clientId);
    },
    authorize(clientId, url) {
      const checker = sessions.get(clientId);
      if (!checker) return deny(`no active session for client '${clientId}'`);
      return checker.check(url);
    },
    authorizeRedirect(clientId, fromUrl, toUrl) {
      const checker = sessions.get(clientId);
      if (!checker) {
        return {
          allowed: false,
          reason: `no active session for client '${clientId}'`,
          stripAuthorization: true,
          haltData: true,
        };
      }
      const from = checker.check(fromUrl);
      if (!from.allowed) {
        return {
          allowed: false,
          reason: `redirect origin out of scope: ${from.reason}`,
          stripAuthorization: true,
          haltData: true,
        };
      }
      const to = checker.check(toUrl);
      if (!to.allowed) {
        return {
          allowed: false,
          reason: `redirect target out of scope: ${to.reason}`,
          stripAuthorization: true,
          haltData: true,
        };
      }
      return { allowed: true, reason: "redirect within profile scope", stripAuthorization: false, haltData: false };
    },
    revokeClient(clientId) {
      sessions.delete(clientId);
    },
    profiles() {
      return Array.from(profiles.values()).map((profile) => ({ ...profile }));
    },
  };
}
