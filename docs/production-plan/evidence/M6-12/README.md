# M6-12 — Beta/V1 gate

## Status
Prepared. Awaiting maintainer release approval. **No tag or release is created or implied.**

## Acceptance (BACKLOG.md: M6-12)
"65 routes plus additional supported surfaces reviewed, verified interoperability and quality, maintainer release approval." Dependencies: M6-05, M6-06, M6-07, M6-09, M6-10, M6-11 (all done).

## Deliverable
- `docs/production-plan/M6-12-beta-v1-gate.md` — Beta/V1 gate spec with:
  - M6 task completion summary (M6-01..M6-11, all done)
  - 65 routes plus additional supported surfaces reviewed (SCREENS.md, M6-02, M6-03)
  - Verified interoperability and quality (M4-02, M4-06, M6-06, M3-07/M3-08, M4-01, M4-03, M6-10, M6-11; validation commands run: typecheck 0 errors, pnpm test all pass, cargo test/release pass, browser matrix 6/6 PASS)
  - Maintainer release approval gate (no tag created; CHANGELOG accurate; AGPL-3.0-only; Section 13 source availability)
  - Public alpha definition (PRODUCT.md:20)
  - Known limitations and signoff

## Source of truth
SCREENS.md (65 routes), BACKLOG.md, HANDOFF.md, PRODUCT.md, all M6 task docs.

## Validation run in this session
- `pnpm run typecheck` — 0 errors (15 workspaces)
- `pnpm test` — all package tests pass
- `cargo test --locked --workspace --all-targets` — Rust tests pass
- `cargo build --locked --workspace --release` — Rust release build
- M5-04 browser matrix — 6/6 PASS (Chromium + Firefox × 3 viewports)

## Gate
Maintainer release approval required to close M6-12 and authorize release (HANDOFF.md, PROJECT-TRACKER.md). No tag created in this session. Link one focused PR with task ID M6-12.

## Next (M7+)
- M7-01 Desktop packaging and OS integrations (depends M5-05, M6-07)
- M7-02 Desktop release and update gate (depends M7-01)
