# LayoutHero — release notes draft (not released)

Status: **DRAFT, NOT RELEASED**. C5-04 is a candidate pending human gates. Do not tag or publish.

- Package version: `0.0.0` (no release tag exists).
- License: `AGPL-3.0-only` (same in root and `apps/web` package manifests).
- Build under test: local `apps/web/dist` from `pnpm --filter web run build` on branch `m2-01-layout-fill`.

## Included in this candidate

- Local-first project list and creation from starter kits (`kit-saas`, `kit-commerce`, `kit-mobile`).
- Canvas editing with frame, rectangle, ellipse and text tools; save, undo/redo and history; local persistence and recovery export.
- Review panel with deterministic `mock-local` proposals: propose, approve, reject, undo.
- Deterministic HTML/CSS and React TSX export for the three starter kits (warnings for unembedded assets; no pixel-parity claim).
- CLI delivery bundle (`bundle`) with tokens, manifest, issues, source, archive and screenshots.
- Self-host Docker static serving with `/healthz`; local `.lhproj` restore drill; SBOM; usage-only cost meters with no billing.
- Truthful limitations list: [known-limitations.md](known-limitations.md).

## Known limits and open gates

See [known-limitations.md](known-limitations.md). In short: no live Figma/Penpot, no paid LLM provider or real Codex turn, no native editor builds, incomplete browser performance matrix, 45 SBOM license entries `NOASSERTION`, and manual/human gates are still open.

## Not claimed

- No alpha/beta release, no tag, no production SLA.
- No pixel-perfect parity, no external provider billing, no human validation claim (keyboard/AT, 12 users, K14 partner trials) until signed evidence exists.
