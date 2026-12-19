# C5-04 — Demo script (supported functions only)

Status: **CANDIDATE PENDING HUMAN GATES**. This is not an alpha release, tag, or beta claim.

Automated run: `node docs/competitive/evidence/C5-04/demo.mjs` (after `pnpm --filter web run build`).
Result: [demo-report.json](demo-report.json) (`ok: true`). Screenshots are in [screenshots/](screenshots/).

## What the demo shows

1. **Local project, offline, no account**
   - Empty `/projects` state.
   - Create a project from starter kit `kit-saas` with a name.
   - Reopen it from the project list.
2. **Edit, save, undo on the local canvas**
   - Open Design (`/p/<id>/design/overview`).
   - Create a rectangle with keyboard tools (`R`, `Enter`); revision 1 → 2, layers 11 → 12.
   - Save (`Zapisz`), reload, and confirm the layer `Prostokąt 1` and revision 2 persist.
   - Create a second rectangle, then undo (`Cofnij`); layer count returns to 12 and the saved state persists.
3. **Proposal review (mock-local)**
   - Propose a deterministic frame color change (`mock-local`, no external AI provider).
   - Reject: proposal status `rejected`, status says the document is unchanged.
   - Propose again, approve: status `applied`, revision advances.
   - Undo approved proposal: status `superseded`, new revision is written and saved.
   - Run line shows elapsed time and `koszt: nieznany (brak cennika)`.
4. **Exports**
   - Three starter kits (`kit-saas`, `kit-commerce`, `kit-mobile`) have HTML, CSS and React TSX files from C4-02.
   - Clean delivery bundle from C4-03 has tokens, manifest, issues, archive, source and screenshots; all manifest hashes verify and requirements are mapped.
   - C4-05 automated gate is `ok: true`.

## What is not supported and is not shown

- No live Figma or Penpot import, no vendor credentials.
- No external AI provider, paid LLM endpoint, or provider billing; only `mock-local`.
- No real Codex model turn, no multi-user collaboration, no server database.
- No pixel-parity claim with another editor, no native macOS/Windows/Linux editor release.
- No early beta promise, no auto-published hosting, no SLA.

## Demo rules

- Show only the functions listed above.
- Keep [known-limitations.md](known-limitations.md) linked from the demo and release notes.
- Do not imply that a skipped human gate is complete: manual keyboard/AT audit, 12-user trial, K14 partner validation, C4-03/C4-05 sign-offs, independent clean-install test and maintainer approval stay open.
