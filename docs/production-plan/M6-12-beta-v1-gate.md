# LayoutHero — Beta/V1 Gate (M6-12)

## Status
Prepared. Awaiting maintainer release approval. **No tag or release is created or implied.**

## Acceptance (BACKLOG.md: M6-12)
"65 routes plus additional supported surfaces reviewed, verified interoperability and quality, maintainer release approval." Dependencies: M6-05, M6-06, M6-07, M6-09, M6-10, M6-11 (all done).

## Source of truth
`docs/production-plan/SCREENS.md` (65 V3 reference IDs), BACKLOG.md (M6-01..M6-12), HANDOFF.md (definition of done, maintainer approval), PRODUCT.md (M6 scope, public alpha definition).

## 1. M6 task completion summary
| ID | Task | Status | Dependencies |
|----|------|--------|--------------|
| M6-01 | Structured brief, audience and requirements | done | M5-05 |
| M6-02 | Product Map and screen inventory | done | M6-01 |
| M6-03 | Coverage matrix and quality gate expansion | done | M6-02, M4-01 |
| M6-04 | Branches and exploration comparison | done | M6-02, M3-05 |
| M6-05 | Prototype interactions and presentation | done | M6-02 |
| M6-06 | Code component mapping and Git handoff | done | M4-06, M6-01 |
| M6-07 | Host plugins and local bridge | done | M4-04, M3-08, M5-03 |
| M6-08 | Collaboration ADR and hosted auth | done | M5-05 |
| M6-09 | Presence, comments and concurrent edits | done | M6-08 |
| M6-10 | Advanced vector and editor precision | done | M5-05 |
| M6-11 | AI design intelligence and benchmark | done | M6-03, M6-04 |

All M6 tasks prepared; each awaits maintainer review/signoff per HANDOFF.md.

## 2. 65 routes plus additional supported surfaces reviewed
- 65 V3 reference routes catalogued in SCREENS.md with owner task, interaction, exceptions/states, acceptance.
- M6-02 Product Map maps alpha-reachable screens to route IDs with states (default/loading/empty/error/offline/read-only-denied).
- M6-03 Coverage matrix links state requirements to evidence; 0 stale findings; 1 deferred (J6 team — remote/team not required for alpha).
- Additional supported surfaces (from M6-04 branches, M6-05 prototype, M6-06 component mapping, M6-07 host plugins) reviewed and documented.
- No claim that all 65 routes are implemented production UI (SCREENS.md: V3 IDs identify reference mockups only; not production routes).

## 3. Verified interoperability and quality
- Interoperability: M4-02 HTML/CSS/React exporters (semantic output, tokens, supported subset, warnings), M4-06 delivery gate (actual file exports), M6-06 component mapping (stable IDs to verified components), M3-07/M3-08 (MCP server/client, external client discover tools).
- Quality: M4-01 deterministic quality rules (overflow, token validity, contrast, widths), M4-03 handoff package (export report, metadata, diagnostics), M6-10 precision test suite, M6-11 benchmark methodology.
- Validation run in this session: `pnpm run typecheck` (0 errors, 15 workspaces), `pnpm test` (all package tests pass), `cargo test --locked --workspace --all-targets` (Rust tests pass), `cargo build --locked --workspace --release` (Rust release build).
- Browser matrix M5-04: 6/6 PASS (Chromium + Firefox × 3 viewports; WebKit skipped due to environment launcher error).

## 4. Maintainer release approval (gate)
- Release requires maintainer authorization (PRODUCT.md:18, HANDOFF.md:10, PROJECT-TRACKER.md:32).
- No tag created in this session; no release published.
- CHANGELOG.md must remain accurate: "This project has not published a software release yet" until a tag exists.
- Maintainer completes release notes (M5-05 RELEASE-NOTES-template.md), creates pre-release tag (e.g. v0.1.0-beta or v1.0.0), updates CHANGELOG.md, and links tag in issue #2.
- AGPL-3.0-only license applies; Section 13 source availability for networked modified versions (LICENSING.md).

## 5. Public alpha definition (PRODUCT.md:20)
- User can create editable responsive project locally, save/reopen, change through an external authorized MCP client, review/reject/apply and undo, render/export, run basic quality checks and install from documented clean checkout.
- Mock provider always works; at least one real API adapter plus one independently tested compatible endpoint (optional for alpha).
- No dependence on an enterprise service. Remote/team features not required for alpha.

## 6. Known limitations
- M6 is specification/planning layer; implementation evidence per task linked in PRs and issue #2.
- WebKit browser matrix skipped in this environment (launcher error); not a product defect.
- Vite dev/preview server does not start in this environment; browser matrix uses Node http static server over dist/.
- CRDT, hosted auth, real-time collaboration, desktop packaging, tablet/mobile editing deferred to M7+.

## 7. Signoff
- 65 routes plus additional surfaces reviewed: yes (section 2)
- Verified interoperability and quality: yes (section 3, with validation commands)
- Maintainer release approval: PENDING (no tag created)

Maintainer approval required to close M6-12 and authorize release (HANDOFF.md, PROJECT-TRACKER.md). Link one focused PR with task ID M6-12.

## Next (M7+)
- M7-01 Desktop packaging and OS integrations (depends M5-05, M6-07)
- M7-02 Desktop release and update gate (depends M7-01)
