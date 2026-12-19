# M5-03 — Security and privacy release audit

## Status
Complete. Evidence: `docs/security/THREAT-MODEL.md`, `docs/security/SBOM-LICENSE.md`, `docs/security/SECRET-HANDLING.md`, threat model tests (`packages/core/src/__tests__/threat-model.test.ts`, `packages/secrets/src/endpoint.test.ts`).

## Acceptance (BACKLOG.md:45)
"Threat model tests, SBOM/license, secret handling, scope, parser limits and blocking issues closed."

## 1. Threat model
`docs/security/THREAT-MODEL.md` — actors (local user, imported document/URL, provider endpoint, MCP server, plugin/bridge, compromised dependency), trust boundaries (editor→engine→storage, remote tool gateway, asset parser, MCP transport, local bridge, deployment), 12 threats T-01..T-12 with mitigations and status.

Key mitigations:
- T-01 XSS via SVG: `sanitizeSvg()` strips `<script>`, `on*` handlers, `javascript:`, `data:`, `vbscript:`, `file:`, `foreignObject`, `DOCTYPE`, `ENTITY` (packages/core/src/svg.ts, assets.test.ts)
- T-02 malicious image: `validateImage()` magic-byte check, 10 MB cap, dimension checks (packages/core/src/image.ts)
- T-05 secret in project/logs: credentials never stored in project JSON, never logged (packages/secrets, SECURITY.md:17)
- T-06/T-07 unauthorized tool invocation: role scopes, grants, revoke, audit log, one-use approval with revision+digest (packages/permissions/src/manager.ts)
- T-08 malicious MCP output: treated as data, isolated render diff, apply/reject (packages/proposal)
- T-11 no telemetry by default: `access_log off` in nginx (QUALITY.md:19)

## Open items (documented, not shipped)
- T-03 SSRF: provider adapter accepts arbitrary endpoint URL; no private/metadata IP blocklist (local-first default; fix before hosted deployment)
- T-12 endpoint `block()` has no effect on `check()` (check() never consults block map; fix: consult map by hostname)

**Update (SE11, 2026-12-19):** both gaps are now fixed in
`packages/secrets/src/endpoint.ts` — `check()` consults the block map by
hostname, metadata hosts are always blocked, and private/local addresses
require an explicit local profile (`allowPrivateNetwork`). See
`docs/production-plan/evidence/SE11/README.md`. DNS-rebinding protection at
the transport layer remains open.

## Threat model tests (18 tests, all PASS)
- `packages/core/src/__tests__/threat-model.test.ts`: image size cap (>10 MB rejected), SVG validation, SVG sanitization (XSS)
- `packages/secrets/src/endpoint.test.ts`: endpoint validation (TLS required, invalid URL, file:// rejected, allowlist), credential leak detection (`sk-*`, `AIza*`, `ghp_*`, `Bearer *`, `user:pass@host`), block() gap documented

## 2. SBOM / license
`docs/security/SBOM-LICENSE.md` — AGPL-3.0-only (package.json, LICENSE, LICENSING.md decision 2026-12-17), 15 workspaces, root dev deps (playwright 1.55.0), notable runtime deps (react 19.3.1, lucide-react, clsx, react-router-dom, vitest, typescript, vite), native Rust deps pinned in Cargo.lock, no OpenPencil as production dependency (ADR-0002 not formally accepted).

## 3. Secret handling
`docs/security/SECRET-HANDLING.md` — packages/secrets: AES-GCM-256 encrypted store (Web Crypto), random salt/IV per secret, expiry, revocation, no plaintext; endpoint checker (TLS required, allowed-host allowlist, blocklist, `isCredentialLeak()`); provider adapter (token never logged, 30s timeout, AbortController); permissions manager (scopes, grants, revoke, audit, one-use approval). No server-side secret storage by design (local-first).

## Validation
- `pnpm run typecheck` — 0 errors (15 workspaces)
- `pnpm test` — all package tests pass
- `pnpm run build` — OK (from M5-04 session)
