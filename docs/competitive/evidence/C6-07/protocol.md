# C6-07 — Predeclared blind benchmark and partner trial protocol

Status: **protocol declared before human/competitor runs; no comparative result claimed.**

This protocol applies `docs/competitive/BENCHMARKS.md` to the 24-task corpus in `docs/competitive/benchmark-corpus.json`. It does not replace `BENCHMARKS.md`. Where a rule differs, the stricter rule in `BENCHMARKS.md` applies.

## 1. Frozen inputs (declared before runs)

- Corpus: `docs/competitive/benchmark-corpus.json` (24 tasks, 6 domains, 4 tasks per domain).
- Split: 6 `pilot` tasks (public development/demo) and 18 `holdout` tasks (primary outcome). No retuning against holdout.
- Frozen manifest with per-task content SHA-256, state/action oracle counts and widths: [`corpus-freeze.json`](corpus-freeze.json).
- Freeze status: **brief/oracle frozen; visual fixture assets are not present in this repository.** The corpus tasks themselves say shared starting assets are "to be prepared". A real trial needs original licensed shared assets and their hashes frozen before any rated run. This remains an open gate.
- Stable IDs: state IDs, action IDs and requirement IDs are preserved from the corpus. Pilot briefs must match the frozen C6-01 fixtures.
- Widths: 390 / 768 / 1440 CSS px. Stress width 320 is reported separately.

## 2. Lanes and runs

- Candidate lane: LayoutHero.
- Comparator lanes: at least 2 relevant matched products for a quality/time claim. Product choice, version, plan, hardware, provider/model, budget and date must be recorded before runs. No competitor is installed, licensed or funded for this evidence; comparator lanes are **not run**.
- Repetitions: 24 tasks x 3 independent seeds = 72 trials per product. Primary outcome uses holdout only: 18 x 3 = 54 trials per product. Pilot runs are separate (18 per product).
- Order/tool counterbalancing is predeclared and must be logged in assignments when human raters are used.
- Seed meaning: for the deterministic candidate preflight, seeds are independent repeats that check reproducibility. For generative/manual trials, each seed must be logged with its actual run conditions.

## 3. Time, budget and caps

- Full brief/implementation cap: 45 minutes per attempt.
- Scoped incremental refinement cap: 12 minutes per attempt.
- Proposed token cap: 40,000 input + 12,000 output per attempt; proposed cost cap: USD 4 per attempt. Actual provider cost must be recorded, not assumed.
- Wall time and hands-on time are recorded separately. Prompt prep, waits, fixes and export/build are included in wall time.
- No provider credits, subscriptions or paid competitor plans are purchased without explicit approval.

## 4. Blinding and rating

- Artifacts are anonymized and normalized; tool names, badges and other identity hints are removed from the rater view without altering the evidence.
- 3 independent blinded raters score each artifact. Rater identity is recorded as `rater-1..3`; consent and training must be recorded before assignment.
- Scale: 1–5 anchored: 1 missing/unusable; 2 extensive rework; 3 usable after moderate repairs; 4 minor repairs only; 5 accepted with no important repair.
- Rubric weights (sum 100): requirement/state coverage 20; visual craft and UX hierarchy 20; responsive and accessible execution 15; editable components and tokens 10; code/build fidelity and reuse 20; safe scoped edits and recoverability 10; handoff clarity and traceability 5.
- Hard failure gates (no weighted average can mask them): unapproved edits or data disclosure; corruption/loss or failed restore; any critical requirement/state unmet; critical accessibility or build blocker; silent unsupported import; invalid legal/license/security gate. An attempt with a hard failure is not accepted until corrected within the cap.
- If code is unavailable for a lane, design-only scoring uses a separately re-normalized denominator that is declared before the run; it is never compared directly with a code-included score.
- Inter-rater agreement must be reported. Missing ratings stay null, not zero.

## 5. Analysis rules (predeclared)

- Primary outcome: holdout split, paired by brief.
- K03/K04 paired differences use bootstrap confidence intervals clustered by brief over the 3 repeated seeds: 10,000 resamples, seed `20261219`, 95% percentile interval.
- If a confidence interval crosses no effect, or results are heterogeneous, report **inconclusive**.
- Report raw distributions, acceptance rates and timeout/failure counts separately. Non-accepted attempts are excluded from speed claims but disclosed.
- A narrower claim may be valid when a broad target is missed; never claim broad superiority without evidence.
- Targets (not results): K03 paired median >=20% less wall time vs two relevant matched competitors; K04 blind mean gain >=0.5/5 vs >=2 competitors, no rubric dimension <3/5, noninferiority margin 0.25/5 on other critical comparisons; K05 >=25% fewer median repair minutes; K02 >=90% accepted holdout attempts for candidate-supported tasks.

## 6. Hard data-quality rules

- No fake baseline numbers for products not tested.
- No fabricated ratings, quotes, consent records or partner outcomes.
- Unsupported features in a rival are reported as scope differences, not scored as zero.
- Secrets, provider credentials and personal data never enter project JSON, logs or evidence.
- Only anonymized synthetic data and real measured outcomes are committed.
- Publishing comparative findings requires maintainer approval.

## 7. Candidate objective preflight scope (what is actually executed here)

Each of the 24 briefs is built deterministically from the frozen corpus. For each task, 3 repeats run and record:

1. `validateBriefGraph` result (orphans, cycles, dangling transitions, traceability mismatches, K01 coverage).
2. Frozen route/state/action IDs and state/action coverage (`packages/quality`).
3. Prototype graph via `prototypeFromBrief` and `validatePrototype` diagnostics.
4. Deterministic brief hash per seed.
5. Measured preflight duration in milliseconds.

These checks are **specification-level only**. They do not produce a designed artifact, export/build result, screenshot, accessibility result, human rating, time-to-acceptance or cost. All those fields are explicitly `null` with status `pending` in [`raw-trials.json`](raw-trials.json) and [`ratings.json`](ratings.json).

## 8. Partner trial (K14)

- Target: 5 consenting design partners.
- Each partner runs up to 4 weekly trials.
- Pass condition: at least 3 partners return after week 1 across 4 weekly trials and at least 3 express a concrete paid use case. Pricing stays a hypothesis.
- Consent must be recorded per partner before the first session. No partner, quote, consent or traction is recorded in this evidence. See [`partner-trial.json`](partner-trial.json).
