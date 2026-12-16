# Implementation handoff to coding agents

Read root AGENTS.md then V3.1 docs, native M0 gate, this plan, machine backlog. No runtime, AI integration, platform client, billing or release assumed. No production change before ADR-0002/engine decision. Work from same current repo and explicit branch/ref; one narrowly scoped PR with real evidence. Do not copy competitor assets or UI; implement independently using V3.1.

## First executable task
C0-01: pin the comparator builds and source/plan/availability; start with OpenPencil prior benchmark revision, current pen.dev, Penpot 2.20 build, Figma and Sketch according to accessible licenses; capture only original synthetic fixtures. C0-02: freeze benchmark corpus, state coverage labels and fairness contract, plus native N0-01. C0-03: use equivalent capability measurement and store reproducible manifests. C0-04/05: review competitive acceptance and UX/cost hypotheses, owner decision. No need to install every rival or access paid accounts to plan; when unavailable mark blocked, not failed. Do not ask for provider keys in committed files.

## Coding sequence after N0 acceptance
M1 original sequence is canonical: workspace/schema → transactions → real native/CPU/WASM rendering proof and CLI → original V3.1 web shell/local durability/edit. Add only dependency-ready competitive acceptance assertions, e.g. C1-01, not 42 new independent epics in parallel. C1..C7 tasks supplement parent M0..M9, do not replace acceptance. A parent task cannot be declared done while its required accepted supplementary work remains unverified. If conflict, original gate wins; record ADR or scope review.

## PR requirements
- Parent milestone/task(s), competitive ID(s), precise scope, blocker and evidence.
- Link requirements and original fixture IDs. Implement own code, document any third-party version/license before import and include provenance.
- Exact commands actually run, test output logs, versions, platform/hardware, diff, before/after, known failures/skips. Actual screenshots from working implementation only.
- Negative cases: empty/error/offline/cancel/stale/conflict, invalid data, permission, recovery as relevant. For UI include responsive and manual keyboard/focus. For MCP include valid and invalid scopes and byte-equivalent no mutation.
- No secret/real customer documents. No arbitrary model shell actions, restricted filesystem/network and approval for external cost or side effects.
- Typed APIs/version, migration/rollback, artifact JSON and short reviewer guide. Use test results to move status planned → in_progress → blocked/done; do not generate fake evidence or update status merely for docs.
- Any public comparison claim requires reproducible comparison, exact population/backend, test category and limitations. Fail release if blocker regardless of relative score.
- Maintainer independently approves architecture, dependency changes, platform priority, cloud/billing and eventual release. Don't merge/publish without authorization.

## Output contract for competitive records
`evidence/<milestone>/<task-id>/{manifest.json,results.json,report.md,artifacts/}` is the proposed evidence structure (create only actual evidence). Manifest includes tool version, task, host, backend, fixture hash, time, trial ID, permissions, model ID/temperature/budget/provider if applicable, blocked features and test commands; results include denominators and raw samples plus failures. Redact secrets and private artifacts; never commit licensed competitor distributions. Docs/benchmark only during M0, actual engine code under existing policy.
