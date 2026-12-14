# Agent execution protocol
Read AGENTS.md, this plan README, PRODUCT.md, UX-UI.md, TECHNICAL.md, AI-MCP.md, QUALITY.md, BACKLOG.md and V3 references. Start M0-01; do not scaffold production before engine/license gate. Execute only tasks with completed dependencies. Maintain a status/evidence log in the repo or issue tracker with planned/in-progress/blocked/done, actual commands, test output and PR SHA; update status only after verification. Prefer one focused PR per work package; parallelize independent tasks only. Never fabricate CI, release or user metrics.
## Definition of done for every task
- Acceptance criteria from backlog plus applicable screen/state contract satisfied.
- Implementation uses shared core and semantic UI components, no duplicate state engine.
- Unit/integration/E2E tests appropriate to risk, actual commands and outcomes recorded.
- Keyboard, responsive, error/offline/permission behavior checked where applicable.
- No secrets, private data, insecure network or license violations.
- Updated docs, migration/compatibility and known limitations; visual evidence for UI.
- Human review for architecture, auth, destructive operations, public API/file format/license/release.
## First task prompt
Implement M0-01 through M0-04 only. Inspect current tree and candidate source at pinned commits, document license and dependency risks, build identical small benchmark fixtures, record reproducible scripts and outcomes, select engine/framework with an ADR or declare blocker/fallback. Do not implement all mockups or claim performance without measurements. Then open a focused PR for maintainer review.
## Multi-agent split after M0
Core engineer owns schema/commands; editor engineer owns renderer/interaction adapters; UI engineer owns shell/components; QA engineer owns fixtures/tests; integration engineer begins only after command API and permission contract. Each interfaces through typed contracts and tests. No overlapping writes to schema/commands without coordination. Merge small vertical slices, not large speculative modules.
## Conflict resolution
This production plan supersedes earlier planning proposals only where inconsistent (scope, navigation, milestones). V3 remains visual baseline and detailed route inventory. When spike evidence requires architecture change, document ADR with evidence and tradeoffs; for changes to user-facing UX beyond approved direction record proposed deviation and reviewer decision. Do not silently redesign or defer acceptance. Keep MVP priorities and future capabilities visible, not all implemented at once.
