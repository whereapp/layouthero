# SE02 — Źródła wdrożenia AGPL (AGPL deployment sources)

Card: `docs/production-plan/v4/SE.md` §SE02 · M5-03 · P0 · Alfa · requires SE01 (done, f824eea).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/platform/src/sourceOffer.ts` — framework-free source offer:
  - `createSourceOffer` links a deployed image digest to the **exact** source
    commit SHA, public tree/archive URLs, build script path
    (`scripts/se02/source-build-drill.mjs`), build instructions
    (`README.md#development`), LICENSE and LICENSING.md notices, optional
    local-changes patch URL. `access: "public-free"` — anonymous download
    without payment (AGPL §13); archive URLs carry no token/payment params.
  - `evaluateSourcePublicationGate` — missing required source files (or an
    invalid SHA / missing digest) **block publication**.
  - `createDeploymentHistory` — after `rollback()` the active offer and the
    visible `sourceLink()` resolve to the **previous artifact**.
  - `sourceLinkMarkup` — visible anchor naming AGPL-3.0-only and the short SHA.
- `apps/web/src/components/SourceLink.tsx` + HelpDrawer "O aplikacji" section —
  visible, keyboard-focusable source link. A deployment sets
  `VITE_SOURCE_OFFER_URL` to the exact deployed revision; default falls back to
  the public repository (no invented deployment URL).
- `scripts/se02/source-build-drill.mjs` — clean-build drill: `git archive` of
  HEAD → fresh temp dir → required-file verification → frozen-lockfile install
  (offline first, networked fallback recorded) → WASM build → typecheck → full
  workspace tests. Writes `source-build-drill.json` with SHA, archive sha256,
  commands, exit codes and durations.

## Commands actually run (real outputs)

```
$ cd packages/platform && pnpm exec vitest run src/sourceOffer.test.ts
 Test Files  1 passed (1)
      Tests  7 passed (7)

$ cd apps/web && pnpm exec vitest run src/components/SourceLink.test.tsx src/components/HelpDrawer.test.tsx
 Test Files  2 passed (2)
      Tests  13 passed (13)

$ cd apps/web && pnpm exec tsc --noEmit -p tsconfig.app.json
(no errors)

$ node scripts/se02/source-build-drill.mjs
[se02] git archive --format=tar.gz -o /tmp/lh-se02-GNxETY/layouthero-source-0a0822fc0aa5.tar.gz HEAD → exit 0 (2209 ms)
[se02] tar -xzf … -C /tmp/lh-se02-GNxETY/clean-build → exit 0 (370 ms)
[se02] pnpm install --frozen-lockfile --offline → exit 1 (1038 ms)   # store lacked playwright tarball
[se02] pnpm install --frozen-lockfile → exit 0 (3229 ms)             # networked fallback, recorded
[se02] cargo build --locked --offline --target wasm32-unknown-unknown -p lh-adapter --release → exit 0 (171900 ms)
[se02] pnpm run typecheck → exit 0 (7007 ms)
[se02] pnpm test → exit 0 (92814 ms)
[se02] OK: source 0a0822fc0aa5bb81bbfcf8b107c80583cbf21188 archive sha256=0bd0a00d8011adafee00b712173aba3e595ef6976d46bf7c28f857c9b1ecf21a
DRILL_EXIT:0
```

Full step log with stdout/stderr tails: `source-build-drill.json` (this dir).
The clean build ran the full workspace test suite successfully from the
archived source (all package suites exit 0).

## Odbiór (acceptance)

- Offer binds image digest ↔ exact commit; archive/tree URLs are public and
  free (`access: "public-free"`, no query params); build script + instructions
  + license + notices are named (tests).
- Clean-build drill: downloaded (archived) source of the exact revision
  `0a0822fc0aa5bb81bbfcf8b107c80583cbf21188` built and passed typecheck + the
  full test suite in a fresh directory — reproducible build evidence.
- Visible link: HelpDrawer renders a labeled, focusable anchor (tests assert
  role, name, href and focus).

## Próba negatywna (negative)

- After rollback the link points to the previous artifact (`deploy-001` digest
  `sha256:aaa111`), never the rolled-back one; rollback past the first
  deployment does not invent an offer (tests).
- Missing LICENSE / README / build script, invalid SHA or missing digest →
  publication gate BLOCKED with the missing list (tests).

## Limitations / open gates

- **No real deployment or publication was performed.** The public archive URL
  (`https://github.com/whereapp/layouthero/archive/<sha>.tar.gz`) becomes live
  only when a maintainer publishes the revision; hosting, the visible link on a
  hosted deployment and anonymous-session verification against a live
  deployment remain **OPEN** (require hosting + publication decision).
- The drill's offline install failed (pnpm store lacked the playwright
  tarball); the networked frozen-lockfile fallback succeeded and is recorded
  in the evidence. A fully offline clean build needs a warmed store.
- Feature comparison "względem wdrożenia" (against a live deployment) is OPEN
  until a deployment exists; the drill verifies the source builds and passes
  its own suite.
