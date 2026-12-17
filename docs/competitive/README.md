# LayoutHero — Competitive Advantage & Delivery Plan V1.0

**Status: proposal, 2026-12-16.** Market review of first-party documentation, not hands-on comparative evaluation. All capabilities, cost/quality claims, prices, targets and schedules for LayoutHero are proposed unless explicitly linked to measured evidence. This supplement does not approve ADR-0002, set licensing policy (see [current terms](../../LICENSING.md)), change the original 60 M0–M9 task IDs, or authorize production scaffolding or release.

## Strategy: from brief to verified product
Do not compete with Figma on the total number of features or with Lovable on hosting a whole application in V1. Win one meaningful workflow: a founder/PM, designer or developer takes a structured brief including states, constraints and acceptance conditions, explores 3 materially different visual directions, commits a coherent editable multi-screen design system, verifies accessibility and responsive behavior, then creates a reviewable source-code handoff using their own components with a traceable acceptance report. A designer can still draw and edit precisely without AI or network. A human or an authorized agent can perform identical typed actions locally.

- Beachhead: AI-assisted product teams of 1–10, design-minded developers, solo builders and open-source projects. Later: enterprise governance and native iPad review.
- Differentiation hypotheses: owned local compiled core; semantic product graph as the shared authority; quality against requirements (not just screenshots); cross-screen protected edits; deterministic reproducible export and code mapping; no account or paywall for local core and BYOK.
- Competitors already support MCP, agents, design systems, variants, code sync and/or whole flows. Neither "AI native" nor "open source" nor "native" alone wins.
- Refuse scope inflation: no generic full-stack backend generator, hosting/CMS, whiteboard/slides, vector illustration suite, complete multi-framework importer, marketplace or simultaneous multi-OS release in initial alpha. Defer those to separately approved work; preserve all V3.1 requirements.

## Start here
1. [Market research and sources](MARKET-RESEARCH.md) — dated evidence, rival-by-rival implications, prices/business model signals, exact links.
2. [Capability matrix](capability-matrix.csv) — confirmed / scoped / unknown evidence; proposed target release and test per capability.
3. [Product and UX contract](PRODUCT-UX.md) — differentiating end-to-end flows and acceptance, aligned to Master Design V3.1.
4. [Execution backlog & sprint sequence](DELIVERY.md) — dependency-based first 8 weeks, beta wedge, owners and release gates; 42 work packages in [backlog.json](backlog.json). Estimates tentative, parent M0–M9 remains authority.
5. [Comparative test protocol](BENCHMARKS.md), [task corpus](benchmark-corpus.json) — 24 original briefs, reproducible tests, fair comparison and proof thresholds. Existing native-engine benchmark contract remains applicable.
6. [Open-source business & distribution](BUSINESS-GROWTH.md) — hypotheses, unit economics, design partner acquisition, release instrumentation and launch safety.
7. [Implementation handoff](HANDOFF.md) — concrete coding-agent start, PR template, acceptance evidence and status discipline.

## Baselines and links
- Existing [Production Master Plan](../production-plan/README.md), [task backlog](../production-plan/BACKLOG.md), [screen contracts](../production-plan/SCREENS.md), [V3.1 visual reference](../../design/master-design-v3.1/README.md).
- Existing [native core proposal](../native-engine/README.md), [M0 gates](../native-engine/EXECUTION.md), [ADR-0002](../adr/0002-native-engine-direction.md), [prior OpenPencil spike](../../benchmarks/m0/openpencil/README.md).
- Existing OpenPencil benchmark on synthetic 500-node fixture: p95 layout+geometry 6.893/4.215/3.532 ms at 320/390/768 CSS px; 5k warm p95 43.802 ms, software browser CPU flush p95 18.5 ms. Useful narrow baseline, not a head-to-head completed native benchmark.

## Proposed acceptance for the first competitive release
- No unapproved dependencies, security blockers, data losses or failing required accessibility/UX state tests. No skipped required gate hidden by a composite result.
- Complete narrow product workflow including sign-in/reset and core product journey states, at 390 / 768 / 1440 widths; all in-scope requirement/state IDs traced. 100% critical and >=90% total requirement-state coverage for evaluated tasks. Stress 320px separately. Actual user tests and browser build required.
- Competitive benchmark: >=20% shorter median time from brief to accepted implementation vs closest supported rival, plus meaningful gain in quality (>=0.5/5 average, blind evaluator) against at least 2 relevant tools on matched tasks; design quality noninferiority otherwise. No broad claim if confidence intervals, missing capability, or tester sampling do not support it.
- Native performance: meet numerical gates from native M0 contract and matched backend/function/hardware comparison. Do not equate GPU superiority with previous software raster figures. Test low-memory, crash recovery and long sessions too.
- Launch label: Alpha after M5 gates; **competitive beta only after M6** product map, branches, collaboration, mapping, intelligence and actual comparative evidence. Component M6 work cannot be silently pulled before current dependencies; a thinner test corpus/brief intake UI may be validated in M0/M3 without changing production scope.

## Owner decisions
Ratify owned-engine research; confirm web-first alpha (current) or explicitly rebaseline macOS-first; approve the beachhead and product graph wedge; accept comparative thresholds and optional cloud price hypotheses. Validate native/competitive execution on real hardware and consenting participants. Keep prior evidence and draft PR; do not merge until owner separately authorizes.
