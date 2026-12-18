# LayoutHero — Alpha Release Checklist (M5-05)

## Status
Prepared. Awaiting maintainer authorization to tag. No release is implied.

## Acceptance (BACKLOG.md:47)
"Clean install by independent tester, release notes and demo verified; maintainer authorizes tag."

## Prerequisites (all done)
- M5-01 Production states and visual QA — done
- M5-02 Optional self-host packaging and storage — done
- M5-03 Security and privacy release audit — done (open items T-03, T-12 documented)
- M5-04 Browser, performance, accessibility and UX tests — done (6/6 browser matrix PASS)

## Clean install verification (independent tester)
Steps to reproduce from clean checkout:

1. `git clone https://github.com/whereapp/layouthero.git && cd layouthero`
2. `pnpm install --frozen-lockfile` — reproducible install from lockfile
3. `pnpm run typecheck` — 0 errors across 15 workspaces
4. `pnpm test` — all package unit tests pass
5. `pnpm run build` — web production build creates `apps/web/dist`
6. `cargo test --locked --workspace --all-targets` — Rust tests pass
7. `cargo build --locked --workspace --release` — Rust release build

Expected: all commands exit 0, no secrets/credentials required, no network access needed for local-first workflow.

## Release notes template
See `RELEASE-NOTES-template.md`. Must be completed by maintainer before tag:
- Version tag (pre-release, e.g. `v0.1.0-alpha`)
- AGPL-3.0-only license confirmation
- CHANGELOG.md entry (accurate, no fabricated features)
- Known limitations (T-03 SSRF, T-12 endpoint block, Vite preview limitation in this env)
- Source availability (Section 13 AGPL for networked modified versions)

## Demo verification
- Local-first: create blank project offline, skip AI, save/reopen, undo, export — no account, no AI provider
- Self-host: `docker build -t layouthero/web -f docker/Dockerfile .` + `docker run -p 8080:80 layouthero/web`, `curl /healthz` -> "ok"
- Backup/restore: export recovery bundle, re-import

## Blocker / gate
- Maintainer authorization required for tag and release (HANDOFF.md, PROJECT-TRACKER.md)
- Do not claim published release until tag exists
- Changelog must remain accurate ("not published a software release yet" until tag)

## Contributor docs supplement
See `contributor-docs.md` (setup, build, test, CI, security reporting).
