# LayoutHero — project tracking and execution

**Single live tracking location: [Master delivery tracker (#2)](https://github.com/whereapp/layouthero/issues/2).** Open the issue for current milestone, checkboxes, status, next steps, blockers and links to work/verification. Subscribe on GitHub if you want progress notifications. Keep it open until the approved program is finished. This file is a permanent index and procedure, not a duplicated status board.

## What the tracker covers

| Source of acceptance | Number | Purpose |
|---|---:|---|
| [Production backlog](docs/production-plan/BACKLOG.md) · [machine-readable](docs/production-plan/backlog.json) | 60 | M0–M9, functional acceptance and dependencies |
| [Native M0 backlog](docs/native-engine/native-m0-backlog.json) · [execution](docs/native-engine/EXECUTION.md) | 12 | Isolated owned Rust engine proof, licensing, native/WASM/GPU, decision |
| [Competitive backlog](docs/competitive/backlog.json) · [delivery](docs/competitive/DELIVERY.md) | 42 | Comparative product-quality and delivery slices mapped to parent work |
| **Total tracked identifiers** | **114** | Nested acceptance slices, not 114 independent epics |

## Approved direction and remaining decision

Owner go-ahead on 2026-12-16: proceed with owned native-engine research and competitive implementation plan. Under the subsequent [license decision](LICENSING.md), preserve AGPL-3.0-only, V3.1 original UX, local-first, independent provider support and current web-first alpha; do not ship OpenPencil as a production dependency. [ADR-0002](docs/adr/0002-native-engine-direction.md) is not formally accepted for production until N0 proof and explicit post-evidence review. No runtime, benchmark victory, paid service, public schema or release is implied by approval of the plan. [PR #1](https://github.com/whereapp/layouthero/pull/1) merged specifications and previous experimental evidence; it did not close the native engine gate.

## Requirement sources

- [Master Production Plan V3.1](docs/production-plan/README.md), [reference screens and visual states](docs/production-plan/SCREENS.md), [visual reference](design/master-design-v3.1/README.md).
- [Native Engine 1.0](docs/native-engine/README.md), [native crosswalk](docs/native-engine/milestone-crosswalk.json), [native benchmark contract](docs/native-engine/benchmark-contract.json).
- [Competitive Advantage V1.0](docs/competitive/README.md), [market research](docs/competitive/MARKET-RESEARCH.md), [24 brief comparison corpus](docs/competitive/benchmark-corpus.json), [comparative quality contract](docs/competitive/BENCHMARKS.md), [business hypotheses](docs/competitive/BUSINESS-GROWTH.md).
- [Previous measured OpenPencil proof](benchmarks/m0/openpencil/README.md), [production handoff](docs/production-plan/HANDOFF.md), [competitive coding-agent handoff](docs/competitive/HANDOFF.md).

## How to track execution

1. Check the master issue for current gate and select a dependency-ready task. Begin N0/C0 research in dependency order; production M1 remains gated.
2. Link one focused PR using task IDs. Mark active work IN PROGRESS in the issue. If there are only earlier artifacts or partial evidence, write PARTIAL; use BLOCKED plus actionable reason if necessary.
3. Run actual acceptance tests, record toolchain, hardware, commands, results, errors and limitations. Cite artifact paths/commit. Never check a task solely on a mock or plan.
4. Check the exact ID in the issue after the verifier has evidence. Parent tasks close only on original and relevant task-local acceptance; for a single slice mapped to multiple parent tasks, track its remaining evidence until the final mapped work completes. Each milestone gate requires all applicable slices. This avoids artificial cycles. M0-03 research may proceed after preliminary N0-03 audit; final N0-11 and M0-04 approval required before M1. C0-05 also requires N0-12; native comparison in C0-03 requires N0-10, comparator-only pilot can run earlier.
5. Update header counts and current next action in the same issue. Do not separately change JSON planning-default statuses to pretend live progress. Link child bugs and PRs to ID; update the spec files only for an explicitly reviewed acceptance/scope change, syncing issue IDs then. Keep decision history in ADR/PRs and link it; no copy of tracker in every PR.
6. Maintainer approval is required for architecture ratification, irreversible API/format commitments, licenses, spend/paid plans, merges and releases. Actual release scope and claims follow verified gates. If issue editing isn't possible, report exact pending update and do not claim that tracker is synchronized.

## First active research path

C0-01 pin accessible rival builds → C0-02 + N0-01 freeze synthetic fixtures and comparator assumptions → N0-02/03 isolated schema and dependency license review → N0-04…10 validated commands/layout/text/CPU/WASM/GPU and matched performance → N0-11/12 final checks + C0 pilot/decision → M0-04 approval. Current status only lives in the master issue, not this static procedure.
