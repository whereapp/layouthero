# C5-04 — Truthful alpha release candidate

Status: **CANDIDATE PENDING HUMAN GATES — not release-ready.**

C5-01, C5-02 and C5-03 automated evidence is present. Human gates remain open: manual keyboard/AT audit, 12 consenting user trials, K14 commercial validation, C4-03/C4-05 human sign-offs, and maintainer release approval. No tag, release, or alpha claim is made.

## Deliverables in this folder

- [alpha-checklist.md](alpha-checklist.md) — gated checklist with current checked/pending state.
- [known-limitations.md](known-limitations.md) — limits that must appear in any release notes or demo.
- [demo-script.md](demo-script.md) — demo walkthrough on supported functions and named unsupported areas.
- [demo-report.json](demo-report.json) — real offline Chromium run (`ok: true`) with screenshots in [screenshots/](screenshots/).
- [demo.mjs](demo.mjs) — script that runs the demo and verifies export artifacts.
- [release-notes-draft.md](release-notes-draft.md) — draft notes matching version `0.0.0`, license `AGPL-3.0-only`, not released.

## Merge rule

Mark `release-ready` only after all human gates pass, a real demo is recorded on supported functions, and the maintainer explicitly approves the release. A maintainer approval is not implied by this file.
