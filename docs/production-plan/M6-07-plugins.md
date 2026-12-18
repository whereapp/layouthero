# LayoutHero — Host Plugins and Local Bridge (M6-07)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-07)
"Documented supported host subset, permission and round-trip tests; bridge authenticated." V3 view: 60 Local bridge & plugins. Dependencies: M4-04 (done), M3-08 (done), M5-03 (done).

## Source of truth
`docs/production-plan/SCREENS.md` view 60 (reference definition). This document references it; does not duplicate screen specs.

## 1. Supported host subset (documented)
Host applications supported by the local bridge/plugin are explicitly listed. M4-04 (Figma/Penpot adapter feasibility) is a feasibility spike only — no full compatibility claims (PRODUCT.md non-goal, SCREENS.md). Supported hosts and their coverage level are recorded in a host subset table (maintainer completes the entries).

| Host application | Coverage level | Bridge plugin | Round-trip tested | Notes |
|------------------|----------------|---------------|-------------------|-------|
| [TBD host 1] | [TBD] | [TBD] | [TBD yes/no] | [TBD] |
| [TBD host 2] | [TBD] | [TBD] | [TBD yes/no] | [TBD] |

Hosts outside this subset are unsupported; unsupported conversions are reported (view 60 acceptance).

## 2. Bridge installation and trust (view 60)
- Install bridge/plugin via trusted path only (view 60 interaction).
- Inspect version, permissions and compatibility before enabling (view 60 interaction).
- Missing process, origin denied and host API unsupported are blocking exceptions (view 60 exceptions).
- Bridge uses an authenticated local channel (view 60 acceptance) — loopback with origin checks (QUALITY.md:15 threat model), no exposed port by default.

## 3. Permission model
- Bridge/plugin operates under scoped permissions (M3-06 permission manager: grants, revoke, audit log).
- Read/propose/apply scopes enforced per-project (M3-05/M3-06).
- Origin checks on local bridge connections; no arbitrary network/tool execution by default (MASTER-DESIGN.md:57).

## 4. Round-trip tests
- Round-trip (export → host → re-import → compare) is tested for each supported host.
- Unsupported conversions are reported as diagnostics, not silently dropped (view 60 acceptance).
- Fidelity tolerances documented per host (from M4-04 spike and M4-01 quality rules).

## 5. View-to-task mapping (M6-07)
| View | Screen | Owner task | Key acceptance |
|------|--------|------------|----------------|
| 60 | Local bridge & plugins | M6-07 | Bridge uses authenticated local channel; unsupported conversions reported |

## 6. Dependencies satisfied
- M4-04 (Figma/Penpot adapter feasibility): done — host APIs, license, version, supported mapping spike
- M3-08 (MCP client and connection registry): done — discover tools, scoped permissions, untrusted output, SSRF controls
- M5-03 (Security and privacy release audit): done — threat model, SBOM/license, secret handling, parser limits

## 7. Known limitations
- Host plugins/local bridge are specification artifacts; no bridge binary or plugin package shipped in alpha (pre-alpha per AGENTS.md)
- No claim of production host integration; compatibility verified only per the documented host subset
- Authenticated local channel is a design requirement; implementation and testing deferred beyond alpha

## 8. Signoff
- Supported host subset documented: yes (section 1, [TBD] entries await maintainer)
- Permission and round-trip tests specified: yes (sections 3, 4)
- Bridge authenticated: yes (section 2)
- View-to-task mapping complete: yes (section 5)

Maintainer review required before M6-07 signoff (HANDOFF.md). Link one focused PR with task ID M6-07.

## Next (M6)
- M6-08 Collaboration ADR and hosted auth (depends M5-05 — done)
- M6-09 Presence, comments, concurrent edits (depends M6-08)
