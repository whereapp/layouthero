# Competitive proof protocol — compare accepted outcomes, not marketing

**Protocol, no executed new trials or scores.** Existing prior measured OpenPencil synthetic benchmark remains separate; see native-engine/BENCHMARKS-QUALITY.md and benchmark-contract.json. This contract augments, not weakens, those thresholds. All comparator versions, permissions, plans, hardware, provider/models and dates must be captured in real results. No paid access or tests were run for this market review.

## 1. Evidence levels
E0 official docs (advertised, scope qualified); E1 verified real user action on exact version; E2 reproducible matched microbenchmark; E3 controlled multi-product task trial; E4 independent replication. Only E2 supports narrow speed claim and E3/E4 supports scoped task-quality claim. A lack of documentation is unknown, not absent. Unavailable features, licenses or exports are reported as such, not counted as benchmark loss. Entire-workflow blocked tasks reported separately with reason. No competitor assets or proprietary interfaces reproduced.

## 2. Fair comparison setup

| Lane | Products | Task method |
|---|---|---|
| A editor precision/engine | OpenPencil, Penpot, Figma, Sketch, native candidate | Same original fonts/shapes/structure where supported, same pixel density and color settings, equivalent features, cold and warm runs. Match hardware/OS/browser/GPU backend; if unable, report separate platform lanes. Use original M0 fixture, additional 5k/50k stress and UI measurements. |
| B design-agent workflow | OpenPencil, pen.dev, Penpot, Figma, Stitch, Claude Design, UX Pilot, LayoutHero | Same task brief, equivalent assets, task time, model where supported, budget and permissions, same acceptance. Provider-locked tools compare *product*, not model/engine; document built-in rescue features and human interventions. |
| C front-end handoff | pen.dev, Figma + appropriate supported code tooling, Builder, v0, Lovable, LayoutHero | Same original React fixture and installed dependencies, same design system, bounded front-end scope, tests, no hidden extra agent/model. Compare accepted code and time when tool can export or modify equivalent code. Native export unsupported in a rival is not scored as zero; report availability separately. |
| D website scope (secondary) | Framer and relevant rivals | Same bounded design+front-end artifact; separate publishing/CMS capabilities from design/quality. Do not compare unshipped hosting. |

Use 24 synthetic fixtures in benchmark-corpus.json across 6 domains, 4 tasks per domain. For each task: brief, shared licensed assets, canonical required screen-state map, three sizes 390/768/1440, explicit 320 stress, scope allowlist, starting design/component fixture, expected checks and known unsupported features. Freeze fixture hash and ground truth before runs; maintain train/demo (6) vs holdout (18) split, no retuning on holdout. The research corpus defines original briefs, not generated visual references or cases already run. Authors may create original asset fixtures in M0; test panel blind to tool.

### Sample size, time and budget (provisional)
- Initial pilot 6 briefs x 3 relevant tools incl candidate x 1 run, plus native smoke. Pilot tunes instrumentation only, not superiority claims. Record failures.
- Main comparison for each closest supported rival and LayoutHero: 24 briefs x 3 independent seeded attempts = 72 tasks per product, 3 independent blinded evaluators/artifact; counterbalance tool/task order. Baseline 3 products = 216 runs. Plan staffing/credit budget before running. Six briefs are public development/demo; report held-out primary outcome on 18 × 3, stratified by domain. No cherry picking.
- Time cap: 45 min per full brief/implementation; 12 min for scoped incremental refinement, predeclared per task, include prompt prep, waits, fixes, export/build. Separate hands-on from wall clock. Same model ID and cost/token cap for BYOK-compatible tools; e.g. proposed 40k input + 12k output tokens, $4 per attempt max (confirm actual provider cost and owner budget). Provider-locked tool record credits/observable usage and same time cap; do not pretend equal model. Do not spend or subscribe without approval. Use vendor-approved export methods.
- Blind quality panel scores anonymized normalized output; remove irrelevant tool badges from evaluator view without altering evidence. Record inter-rater agreement and per-criterion notes. Manual user task evaluation by a separate consenting group, see PRODUCT-UX.md; consistent instructions and training.

## 3. Scoring and non-negotiable gates
Per run, judge 1–5 anchored to rubric: 1 missing/unusable, 2 extensive rework, 3 usable after moderate repairs, 4 minor repairs only, 5 accepted with no important repair. Weighted normalized 0–100 score, with raw dimensions:

| Criterion | Weight | Evidence |
|---|---:|---|
| Requirement/state coverage | 20 | frozen required screen-state pairs; walk all critical transitions |
| Visual craft and UX hierarchy | 20 | blinded raters compare visual and interaction quality; original brand intent |
| Responsive & accessible execution | 15 | layout across widths, real keyboard/focus/manual + automation, errors |
| Editable components and tokens | 10 | semantic tree, reuse, propagation and preservation of overrides |
| Code/build fidelity & reuse | 20 | clean build/test, semantic tags, existing mapped components, rendered differences |
| Safe scoped edits and recoverability | 10 | base revision, approval, blocked scope, rollback/no loss |
| Handoff clarity and traceability | 5 | report maps requirements to nodes, source, tests and missing support |

No weighted average can mask hard failures: unapproved edits/data disclosure; corruption/loss, failed restore; any critical req/state unmet; critical accessibility or build blockers; silent unsupported import; invalid legal/license/security gate. Attempt is unaccepted until corrected within predeclared time cap. If code isn't available, lane B can score design-only with separately declared denominator and weights re-normalized *before* run; never compare it with code-included score. Separate shared-task subset selection before trials. Unsupported products reported as scope differences with documentation and independently checked where possible.

## 4. Metrics / thresholds (targets, not results)
| ID | Measure | Proposed pass |
|---|---|---|
| K01 | Critical requirement pairs and actions | 100% in scope, no dangling transitions; >=90% all frozen pairs (unsupported stays in denominator for own release) |
| K02 | Accepted end-to-end trials | >=90% of candidate supported holdout attempts within cap, report denominator and failures |
| K03 | Time to accepted output | paired median >=20% less wall time vs two relevant matched competitors; report censored failures and completion rate separately; do not claim speed if acceptance drops |
| K04 | Quality | blind mean gain >=0.5/5 on matched aggregate against >=2 competitors; no dimension <3/5; on other critical comparisons no material decline (predeclare noninferiority margin 0.25/5); report CIs |
| K05 | Human repair burden | count correction operations + minutes, target >=25% fewer median repair minutes against closest agent comparator; document who did each repair |
| K06 | Context and spend | per accepted attempt total actual observable model/tool cost, efficiency target <= matched comparator median where costs comparable; provider-locked unknown not zero |
| K07 | Layout and viewport | native benchmark target p95 <=2.5ms 500 nodes, <=30ms full 5k nodes, <=8ms incremental 5k; visible frame p95 <=16.7ms and draw <=12ms on reference hardware, all matched functionality; 50k reported stress |
| K08 | Local integrity | 100% atomic rollback/replay/stale scope cases and recovery fixture matrix; 100 crash injection rounds where supported, no data loss beyond explicitly documented/accepted durable boundary |
| K09 | Export | 100% in-scope clean build/test fixtures; all required mapped primitives used; zero silent degradation; screenshot tolerance calibrated on identical backend (goal SSIM >=0.97 plus no clipped critical content; do not use SSIM as sole gate) |
| K10 | Accessibility | zero unresolved critical/high findings on release workflows, exact rule/version/viewport; manual keyboard/AT acceptance, no claim of blanket certification |
| K11 | Local onboarding | >=10/12 complete first local edit save/restore/export; >=9/12 scoped edit+rollback without help; report median and individual blockers |
| K12 | CPU/GPU/memory | raw native/web per fixture peak/steady RSS, first interactive, pan/zoom/caret latency, 50k stress; set numeric memory/cold budget after N0 pilot before main trial to avoid baseless hardware claim |
| K13 | Safe agent | 100% cross-project, stale, revoked, replay, injection and path escape negative cases preserve original snapshot; 0 unauthorized side effects |
| K14 | Commercial validation | 5 consenting design partners; >=3 return across 4 weekly trials and >=3 express concrete paid use case; no fake traction; pricing hypotheses only |

K03/K04: paired analysis by brief, bootstrap CI by brief (cluster repeated seeds), raw distributions and evaluator uncertainty, declare sample/rules beforehand; if confidence interval crosses no-effect or results heterogeneous, report inconclusive. No repeated tuning against held-out set. Expose acceptance-rate differences and timeouts (non-accepted omitted from speed claim but disclosed). A narrower claim may be valid even if broad target missed.

## 5. Output and reproducibility 
Each tool x trial writes manifest, fixture hash, version/plan/hardware/backend, clean commands, raw sample timings, screenshots/node tree where export permitted, semantic graph and issue list, cost data and notes. Code test/build artifacts, diffs, and human ratings with consent; only anonymized synthetic data committed. No fake baseline numbers for tools not tested. If current dependency/security/license prohibits running, block rather than bypass. Report per-task outcomes and absolute values, not just percentages; source evidence refreshed per release. Publish limited factual findings only after explicit release approval.
