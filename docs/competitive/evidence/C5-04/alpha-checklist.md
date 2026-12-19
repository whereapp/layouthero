# Alpha release checklist (C5-04)

Overall status: **CANDIDATE PENDING HUMAN GATES**. Do not tag or publish.

## Automated / evidence gates

| Gate | Status | Evidence |
|---|---|---|
| C5-01 alpha state + accessibility audit | AUTOMATED COMPLETE; MANUAL PENDING | route-state matrix, 4-width audit `ok: true`, UX report, disabled-reason follow-up; manual keyboard/AT and 12-user trial pending |
| C5-02 self-host, privacy, cost meters | AUTOMATED COMPLETE; K14 HUMAN PENDING | ops report, restore drill, CycloneDX SBOM, privacy/cost report; 98 provider + 41 secrets tests; K14 partner trials not claimed |
| C5-03 performance gate | AUTOMATED EVIDENCE PRESENT; GATE PENDING C5-02 | [report](/home/daniel/.t3/scratch/2026-12-16-utworz-layouthero-i-pobierz-repo-a91e4477/layouthero/docs/competitive/evidence/C5-03/report.json): 500/5k/50k measured, 100 warm + 10 declared cold, explicit gaps (WebKit/protocol, browser-matched fixture, native UI, 768/390 perf not measured) |
| C4-03 manual keyboard review | PENDING HUMAN | `docs/competitive/evidence/C4-03/keyboard-review.md` unsigned |
| C4-05 human review | PENDING HUMAN | `docs/competitive/evidence/C4-05/human-review.md` unsigned |
| C4 Figma/Penpot live access | NOT RUN | fixture assessments only; no vendor credentials |
| C3-05 real Codex model turn | NOT RUN | server registered, Codex `Not logged in` |
| C3-06 real paid LLM endpoint | NOT RUN | mock + local authorized HTTP adapters only |
| TypeScript typecheck | PASS (2026-12-19) | `pnpm run typecheck` exit 0 |
| C4 automated gates | PASS | C4-01 21/21 quality tests; C4-02 3 kits + export 8/8; C4-03 CLI tests; C4-04 importer tests; C4-05 `ok: true` automated parts |

## Product/demo checks

- [x] Local project open/edit/save/undo path demonstrated without account or network ([demo-report.json](demo-report.json)).
- [x] Proposal review path demonstrated: propose → approve → persist → undo; reject leaves document unchanged ([demo-report.json](demo-report.json)).
- [x] Export path verified on the 3 starter kits and one clean fixture; delivery bundle contains tokens, manifest, screenshots, issues and source archive ([demo-report.json](demo-report.json)).
- [x] Demo shows only supported functions and names every unsupported area ([demo-script.md](demo-script.md)).
- [x] Known limitations are linked from demo and draft release notes ([demo-script.md](demo-script.md), [release-notes-draft.md](release-notes-draft.md)).
- [x] No simulated successful action is shown in demo or UI (demo asserts real persistence, revision changes and proposal status).
- [ ] Clean install tested by an independent tester.
- [x] Release notes draft matches the actual build; version `0.0.0`, license `AGPL-3.0-only`, not released ([release-notes-draft.md](release-notes-draft.md)).
- [x] No early beta, native-platform, or pixel-parity claim appears in docs or demo.

## Maintainer approval (required, separate from automated gates)

- Maintainer name: ____________________
- Date: __________
- Decision: approve / block
- Approved tag (if any): ____________________
- Notes:

Without this signature C5-04 remains blocked.
