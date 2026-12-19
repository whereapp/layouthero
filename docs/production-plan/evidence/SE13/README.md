# SE13 — Łańcuch dostaw (supply chain)

Card: `docs/production-plan/v4/SE.md` §SE13 · M5-03 · P0 · Alfa · requires SE12 (done, f8ad152).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/quality/src/supplyChain.ts` — framework-free verification:
  - `verifyLockfilePins` — every npm package needs an integrity hash, every
    registry crate a checksum (workspace crates exempt); reuses the SE01
    lockfile parsers.
  - `verifyArtifactChecksums` — expected vs actual sha256 per artifact;
    mismatches, missing and unexpected files all fail.
  - `diffInventory` / `annotateDrift` — added/removed/version-changed
    components vs the approved baseline; every difference needs reason+owner.
  - `verifyReleaseToolPins` + `RELEASE_TOOL_PINS` — pnpm 9.15.0, Node 22,
    cargo-audit 0.23.0 (as pinned in package.json/ci.yml).
  - `evaluateSupplyChainGate` — BLOCKED on pin/checksum/tool problems or
    unexplained drift.
- `scripts/se13/verify-supply-chain.mjs` (+ `.test.ts` runner) — verification
  protocol on real data: lockfile pins, tool pins from actual config, dist
  artifact checksums vs `docs/security/artifact-checksums.json`, inventory
  drift vs `docs/security/approved-dependency-set.json` (annotations in
  `docs/security/drift-annotations.json`), and clean-build reproduction
  (regenerates the SE01 register, compares component sets, restores the
  committed artifact). Writes `verification-protocol.json`.
- `.github/workflows/ci.yml` — supply-chain step after build + secret scan.
- Baselines recorded: `docs/security/artifact-checksums.json` (3 text
  artifacts), `docs/security/approved-dependency-set.json` (495 lockfile
  components; engineering baseline — maintainer approval OPEN).

## Commands actually run (real outputs)

```
$ cd packages/quality && pnpm exec vitest run
 Test Files  6 passed (6)
      Tests  48 passed (48)      # 28 pre-existing + 10 SE01 + 10 SE13

$ node scripts/se13/verify-supply-chain.mjs        # first run: baselines created
[se13] pins=true tools=true checksums=true drift=0 reproduced=true gate=OPEN
EXIT:0

$ node scripts/se13/verify-supply-chain.mjs        # second run: verifies vs baselines
[se13] pins=true tools=true checksums=true drift=0 reproduced=true gate=OPEN
EXIT:0   (checksums.baselineCreated=false, drift.baselineCreated=false)
```

Protocol details: `verification-protocol.json` (this directory).

## Odbiór (acceptance)

- Clean build reproduces the inventory: the SE01 register regenerated from the
  current tree matches the committed component set exactly
  (`inventoryReproduced=true`); the SE02 drill additionally built the full
  workspace from a `git archive` of the exact source (see SE02 evidence).
- Pins complete: 175 npm packages with integrity, 268 crates (registry crates
  checksummed; workspace crates exempt).
- Every drift requires reason+owner: annotated drift opens the gate,
  unannotated/partially annotated drift blocks (tests).

## Próba negatywna (negative)

- Mismatched artifact checksum → verification fails and the supply-chain gate
  is BLOCKED ("artifact checksum mismatch") — publication blocked (test).
- Missing/unexpected artifacts fail (test).
- Missing integrity/checksum in lockfiles reported per component (test).
- Drifted tool versions (e.g. pnpm 9.14.0) → BLOCKED (test).
- Unexplained inventory drift → BLOCKED; owner without reason still BLOCKED
  (tests).

## Limitations / open gates

- The approved dependency set is an **engineering baseline**; formal maintainer
  approval of the set is **OPEN**. Drift annotations file does not exist yet
  (no drift at this revision).
- Checksum baselines cover text artifacts of the web build; binary artifacts
  (wasm) are excluded (same limitation as SE12).
- Checksum verification detects tampering after the baseline is recorded; it
  does not sign artifacts (signing is SE12's release gate).
- CI reproducibility of vite output hashes across machines is assumed for the
  same source+lockfile; a differing CI build would surface as a checksum
  mismatch requiring explanation (intended gate behavior).

## Integration correction (2026-12-19, coordinator)

The committed `docs/security/artifact-checksums.json` held checksums of `apps/web/dist` with no link to the sources, so any later code change failed the gate. The baseline now stores `sourceFingerprint` (SHA-256 over paths and contents of tracked `apps/web`, `packages`, `package.json`, `pnpm-lock.yaml`). Same fingerprint: checksums must match or the gate is `BLOCKED`. Changed fingerprint: the baseline is re-recorded and the protocol shows `baselineCreated: true`.

Check run: delete baseline → `node scripts/se13/verify-supply-chain.mjs` (records) → `pnpm --filter web run build` → script again: exit 0, `baselineCreated: false`, checksums ok. Shows the web build is reproducible on this host. A release still needs a baseline recorded from the release commit; that stays OPEN.
