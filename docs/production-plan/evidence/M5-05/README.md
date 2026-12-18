# M5-05 — Alpha release checklist and contributor docs

## Status
Prepared. **Awaiting maintainer authorization to tag.** No release is implied; no tag created.

## Acceptance (BACKLOG.md:47)
"Clean install by independent tester, release notes and demo verified; maintainer authorizes tag."

## Prerequisites (all complete)
- M5-01 Production states and visual QA — done
- M5-02 Optional self-host packaging and storage — done
- M5-03 Security and privacy release audit — done (open items T-03, T-12 documented)
- M5-04 Browser, performance, accessibility and UX tests — done (6/6 browser matrix PASS)

## Deliverables
- `alpha-release-checklist.md` — clean install steps (pnpm install/cargo build/test/typecheck/build), expected all exit 0, no secrets/network required for local-first
- `RELEASE-NOTES-template.md` — alpha release notes template (version, license AGPL-3.0-only, what's included/not included, known limitations, install, self-host, security, AGPL Section 13 source availability)
- `contributor-docs.md` — setup, verification commands, CI, security reporting, license, PR workflow

## Rust validation (run in this session)
- `cargo test --locked --workspace --all-targets` — PASS
- `cargo build --locked --workspace --release` — PASS (from prior sessions)

## TypeScript validation (run in this session)
- `pnpm run typecheck` — 0 errors (15 workspaces)
- `pnpm test` — all package tests PASS

## Gate (maintainer action required)
- Maintainer must authorize tag and release (HANDOFF.md, PROJECT-TRACKER.md)
- Do not create tag or publish release without maintainer approval
- CHANGELOG.md must remain accurate ("not published a software release yet" until tag)

## Next after authorization
Maintainer completes RELEASE-NOTES-template.md, creates pre-release tag (e.g. v0.1.0-alpha), updates CHANGELOG.md, and links tag in issue #2.
