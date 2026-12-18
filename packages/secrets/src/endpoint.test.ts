// Endpoint security tests — M5-03 (SSRF, endpoint validation, credential leak).
import { describe, it, expect } from "vitest";
import {
  createEndpointChecker,
  isCredentialLeak,
} from "./endpoint";

describe("T-04 endpoint validation (provider adapter)", () => {
  const checker = createEndpointChecker({ requireTls: true, allowedHosts: [] });

  it("rejects http:// (TLS required)", () => {
    const r = checker.check("http://example.com/read");
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain("TLS");
  });

  it("rejects invalid URL", () => {
    const r = checker.check("not-a-url");
    expect(r.allowed).toBe(false);
    expect(r.reason).toContain("Invalid");
  });

  it("rejects file:// scheme", () => {
    const r = checker.check("file:///etc/passwd");
    expect(r.allowed).toBe(false);
  });

  it("allows https:// example host when no allowlist restrict", () => {
    const r = checker.check("https://example.com/read");
    expect(r.allowed).toBe(true);
  });

  it("block() does not affect check() (gap: check() never reads blocked map)", () => {
    const c = createEndpointChecker({ requireTls: false, allowedHosts: [] });
    c.block("https://evil.example.com/read", "test block");
    // check() creates a fresh endpoint (blocked: false) and never consults the map.
    const r = c.check("https://evil.example.com/read");
    expect(r.allowed).toBe(true);
    // isBlocked() reads the map directly (works independently).
    expect(c.isBlocked("https://evil.example.com/read")).toBe(true);
  });

  it("does NOT block private/metadata IP by default (gap T-03)", () => {
    // Local-first default: endpoint is user-controlled; no SSRF blocklist enforced.
    // Documents known gap — fix required before hosted deployment.
    for (const url of [
      "https://169.254.169.254/",
      "https://127.0.0.1/",
      "https://10.0.0.1/",
      "https://172.16.0.1/",
      "https://192.168.1.1/",
    ]) {
      const r = checker.check(url);
      expect(r.allowed).toBe(true);
    }
  });

  it("enforces allowedHosts allowlist when configured", () => {
    const c = createEndpointChecker({ requireTls: true, allowedHosts: ["api.example.com"] });
    expect(c.check("https://api.example.com/read").allowed).toBe(true);
    expect(c.check("https://evil.example.com/read").allowed).toBe(false);
    expect(c.check("https://api.evil.example.com/read").allowed).toBe(false);
  });
});

describe("T-05 credential leak detection", () => {
  it("detects sk-* pattern", () => {
    expect(isCredentialLeak("sk-abcdef12345678901234")).toBe(true);
  });
  it("detects AIza* pattern", () => {
    expect(isCredentialLeak("AIza1234567890abcdef123456")).toBe(true);
  });
  it("detects ghp_* pattern", () => {
    expect(isCredentialLeak("ghp_1234567890abcdef1234")).toBe(true);
  });
  it("detects Bearer token pattern", () => {
    expect(isCredentialLeak("Bearer abcdef1234567890")).toBe(true);
  });
  it("detects user:pass@host pattern", () => {
    expect(isCredentialLeak("user@example.com:pass@")).toBe(true);
  });
  it("does not flag non-secret text", () => {
    expect(isCredentialLeak("hello world")).toBe(false);
    expect(isCredentialLeak("https://api.example.com/v1")).toBe(false);
  });
});
