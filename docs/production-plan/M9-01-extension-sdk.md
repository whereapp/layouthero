# LayoutHero — Extension SDK and ecosystem (M9-01)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M9-01)
"Sandboxed sample extension, API versioning, permissions and distribution rules." Dependencies: M6-12 (done).

## Source of truth
SCREENS.md view 88 "Plugin install & trust" (permission changes, unsupported version, revoke) maps to M6-07/M9-01. No dedicated V3 screen views for M9-01 beyond this reference.

## 1. Sandboxed sample extension
- Sample extension demonstrates core Extension SDK capabilities: reading project data, proposing layout changes, adding UI panels, hooking into command palette.
- Extension runs in sandboxed context (no arbitrary code execution, no direct filesystem access, no network unless explicitly permitted).
- Sample extension source included in repo as reference; not loaded by default in alpha.

## 2. Extension API
- Typed API surface: `readProject()`, `proposeOperations()`, `addUIPanel()`, `registerCommand()`, `onProjectChange()`.
- API versioning: semver with stability levels (stable/beta/deprecated); breaking changes only on major version.
- Capabilities declared in extension manifest: required permissions, API version, supported host versions.
- Extension manifest validated on install (required fields, permission scope, version compatibility).

## 3. Permissions
- Permission model extends M3-06 (ROLE_SCOPES, grants, revoke, audit).
- Extension requests permissions at install: `project:read`, `project:propose`, `ui:panel`, `command:register`.
- User grants/denies per-project or globally; revocable at any time (M3-06 revoke).
- One-use approval for destructive operations via extension (M3-06 consumeApproval).
- Untrusted extensions: output treated as data, not instructions (SECURITY.md:18).

## 4. Distribution rules
- Extensions distributed as signed packages (format TBD — maintainer decision).
- Sandbox verification before load; invalid signature or tampered package rejected.
- No automatic updates without explicit user consent; update checks optional.
- Distribution channels: local file, private registry, public registry (maintainer policy).
- No marketplace claims; distribution mechanism is out of scope for alpha (PRODUCT.md non-goals).

## 4. SDK structure
- `@layouthero/extension-sdk` package (not implemented in alpha; spec only).
- SDK provides typed client library for extension authors; no runtime dependency on host internals.
- Host implements extension host API; extension communicates via message passing (postMessage / native bridge).
- Version negotiation on extension load; incompatible versions fail gracefully.

## 5. View/task relationship
SCREENS.md view 88 "Plugin install & trust" (M6-07/M9-01) — permission changes, unsupported version, revoke.

## 6. Dependencies satisfied
- M6-12 (Beta/V1 gate): done — routes, interoperability, quality gates reviewed

## 7. Known limitations
- Extension SDK is a specification artifact; no runtime SDK or host implementation in alpha (pre-alpha per AGENTS.md)
- No sample extension built or tested
- No distribution mechanism implemented
- Private adapters separate from core SDK (PRODUCT.md:24)

## 8. Signoff
- Sandboxed sample extension specified: yes (section 1)
- Extension API with versioning specified: yes (section 2)
- Permissions specified: yes (section 3)
- Distribution rules specified: yes (section 4)
- SDK structure specified: yes (section 4)

Maintainer review required before M9-01 signoff (HANDOFF.md). Link one focused PR with task ID M9-01.

## Next (M9)
- M9-02 Website adaptation and implementation verification (depends M9-01, M6-11 — both done)
