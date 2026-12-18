# LayoutHero — AI Design Intelligence and Benchmark (M6-11)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-11)
"High-level design tasks, blind evaluation baseline and published reproducible results." Dependencies: M6-03 (done), M6-04 (done).

## Source of truth
Builds on M3-01 (Provider interface/mock/capabilities), M3-04 (AI task runner and context composer), M3-09 (AI/MCP vertical slice gate), PRODUCT.md (J2 AI journey, success metrics), QUALITY.md (benchmarks, performance targets), SECURITY.md (no secret logging, mock provider). No dedicated V3 screen views for M6-11.

## 1. High-level design tasks
- High-level design tasks expressed via accepted brief (M6-R-01) and scoped agent context (M6-R-06).
- Agent/integrator (J3 journey, PRODUCT.md:14) discovers typed operations, reads scoped context, proposes validated edits, renders/tests/exports headlessly.
- Mock provider always works for tests and offline authoring (SECURITY.md:17, PRODUCT.md:3).
- Real API adapter optional for alpha; at least one independently tested compatible endpoint before claiming real provider support (PRODUCT.md:20).
- No medical, legal or business claims through generic AI output (PRODUCT.md:22).

## 2. Blind evaluation baseline
- Blind evaluation compares AI-assisted vs manual workflow on the same design tasks.
- Metrics: completion, time, errors, subjective ease and visual clarity (PRODUCT.md:26 usability process).
- Objective checks separated from heuristic AI guidance (PRODUCT.md:26).
- Baseline recorded with actual conditions (hardware, fixture, provider, prompts); no fabricated metrics (AGENTS.md).
- Initial cohort: at least 5 people per designer/developer/beginner cohort (PRODUCT.md:26).

## 3. Published reproducible results
- Benchmark methodology published; commands, fixture, hardware, provider versions recorded.
- Results are actual measured outcomes, not invented popularity signals or generated signals (AGENTS.md).
- Reproducible: same fixture, same commands, same conditions produce comparable results.
- No claims of superiority before evaluation (PRODUCT.md:3).
- Benchmark artifacts linked from issue #2 and evidence docs.

## 4. Security and privacy in AI benchmark
- No secrets in logs, docs, or exported project files (SECURITY.md:17).
- Provider credentials never stored in project JSON; never logged.
- Fake credentials and fixtures in tests (AGENTS.md).
- Tool output treated as data, not instructions (SECURITY.md:18).
- SSRF protections and endpoint validation (M3-02 endpoint checker, M3-08 SSRF controls).

## 5. View/task relationship
No dedicated V3 screen views for M6-11; builds on:
- SCREENS.md views 30–34 (Agent workspace, Context composer, Task run, Visual diff, Proposal review — owned by M3-04/M3-05)
- PRODUCT.md J2 AI journey

## 6. Dependencies satisfied
- M6-03 (Coverage matrix): done — state requirements linked to evidence
- M6-04 (Branches and exploration comparison): done — independent alternatives, compare directions
- M3-09 (AI/MCP vertical slice gate): done — external agent creates proposal, user applies/undoes, denied operations fail safely

## 7. Known limitations
- AI design intelligence is a specification artifact; no live AI provider integrated in alpha (mock only)
- Blind evaluation baseline not yet executed (requires maintainer-approved cohort and real provider access)
- Published reproducible results pending execution; not claimed as completed
- No universal performance claims (QUALITY.md:10 — no premature optimization over correctness)

## 8. Signoff
- High-level design tasks specified: yes (section 1)
- Blind evaluation baseline specified: yes (section 2)
- Published reproducible results specified: yes (section 3, pending execution)

Maintainer review required before M6-11 signoff (HANDOFF.md). Link one focused PR with task ID M6-11.

## Next (M6)
- M6-12 Beta/V1 gate (depends M6-05, M6-06, M6-07, M6-09, M6-10, M6-11)
