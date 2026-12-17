# Repository instructions for coding agents

Applies to the entire repository unless a more specific AGENTS.md exists.

## Current state

This is a pre-alpha specification repository. Do not claim that an editor, provider integration, plugin, test suite or release exists unless you verify it in the current tree. Read README.md, ROADMAP.md, ARCHITECTURE.md, docs/editor-ux.md and docs/integrations.md before implementation.

## Engineering rules

- Implement one small, end-to-end milestone at a time. Prefer simple, testable code over speculative abstractions.
- Keep the document model independent of UI frameworks, provider SDKs and plugin hosts.
- All document mutations must use a validated command/transaction API. Preserve stable IDs, version compatibility and undo/redo.
- Never give an LLM direct filesystem, shell or unrestricted network access by default. Scope MCP permissions; preview destructive or broad changes before applying.
- Never commit API keys, credentials, real user designs or private logs. Use fake credentials and fixtures in tests.
- Respect third-party licenses and record attribution. Do not copy proprietary implementations or assets.
- Preserve accessibility, keyboard navigation and meaningful focus states.
- Avoid invented metrics, fake test results, generated popularity signals and claims of unsupported features.
- Do not silently change the license, public APIs, file format or project scope.

## Validation

Reproducible commands:

TypeScript workspace (repository root, Node.js 22 and pnpm 9.15.0): `pnpm install --frozen-lockfile && pnpm run typecheck && pnpm test && pnpm run build`
Native engine (repository root): `cargo check --locked --workspace && cargo clippy --locked --workspace --all-targets && cargo test --locked --workspace --all-targets && cargo build --locked --workspace --release`

CI runs both workspaces on every push and PR to `main` (`.github/workflows/ci.yml`). Add regression tests for changed behavior, especially serialization, undo, permissions and MCP validation.

## Handoff

Summarize changes, tests actually run and their outcomes, limitations, and next steps. Keep README and roadmap accurate. Prefer focused commits and pull requests; do not merge or publish releases unless requested by a maintainer.

## Approved design reference

Use `design/master-design-v3/MASTER-DESIGN.md`, `screens.json`, `design-tokens.json` and `index.html` as the V3 visual/UX reference. Start with the engine spike and a tested end-to-end editing workflow; do not mistake mock UI, fictional data, or sample AI/MCP operations for a working product. Do not copy prototype-only screen-catalog navigation into the production UI. Follow LICENSING.md and preserve AGPL-3.0-only and truthful project status.

## Production execution baseline

Read `docs/production-plan/README.md` and `BACKLOG.md` in that directory before implementation. This plan supersedes inconsistent earlier scope/navigation/milestone proposals. Start M0-01 and execute dependency-ready tasks; use HANDOFF.md definition of done. V3 prototype is visual reference, not production behavior. Do not mark visual states or tools complete without real evidence.

## V3.1 visual reference

Use `design/master-design-v3.1/index.html`, `production.html` and `production-manifest.json` for revised navigation, contextual editor examples and state references. The production plan remains the functional authority. A specimen or simulated state is not a completed component, engine or integration. Do not mark the backlog done from mockups.

## Single live delivery tracker

Use [Master delivery tracker (#2)](https://github.com/whereapp/layouthero/issues/2) before starting work. Read [PROJECT-TRACKER.md](PROJECT-TRACKER.md) and referenced acceptance definitions. Choose a dependency-ready ID, link the work PR and actual evidence to that ID, and update the issue after verified work. The three backlog JSON files are requirement/acceptance definitions; their original status fields are historical planning defaults, not a second live board. Do not copy progress into parallel checklists. Shared slices mapped to several parents may close after the individual task-local acceptance; at the milestone gate all applicable slices must be verified. No M1 production implementation until M0-04 and formal ADR-0002 approval after N0 proof. If GitHub cannot be updated, report the blocker and exact intended issue update rather than claim completion.
