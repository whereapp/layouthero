# SE12 — Sekrety wydania (release secrets)

Card: `docs/production-plan/v4/SE.md` §SE12 · M5-03 · P0 · Alfa.
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/secrets/src/releaseScan.ts` — release artifact secret scanner:
  reuses `isCredentialLeak` (shared patterns) at line level, plus PEM private
  keys, AWS access keys, GitHub/Slack tokens and secret-like assignments.
  Findings carry masked previews only (never the full secret) and block the
  scan gate.
- `packages/platform/src/releaseGate.ts` — `evaluateReleaseSecretsGate`:
  publication requires the protected `release` environment, a valid package
  signature, passing secret scan, provenance (SE01), source offer (SE02) and
  supply-chain (SE13) gates. `forkPrSecretPolicy` documents zero secrets for
  fork PRs.
- `scripts/se12/scan-release.mjs` + `scan-release.test.ts` — scans the real
  built artifacts (`apps/web/dist`), writes `release-scan.json`, fails on any
  finding. `scripts/se12/release-gate.mjs` + `release-gate.test.ts` — reads
  maintainer-provided `release-evidence.json`; without it the gate is BLOCKED
  and the runner exits 1 (publication cannot proceed).
- `.github/workflows/ci.yml` — explicit `permissions: contents: read`
  (least privilege; fork PRs get no secrets) and a secret-scan step after
  build in the TypeScript job.
- `.github/workflows/release.yml` — manual-dispatch publication stage bound to
  the protected `release` environment; runs tests, build, secret scan,
  provenance and the release secrets gate.
- `docs/security/CI-PERMISSIONS.md` — CI permissions matrix + test-key
  rotation/revocation runbook + open maintainer gates.

## Commands actually run (real outputs)

```
$ cd packages/secrets && pnpm exec vitest run
 Test Files  6 passed (6)
      Tests  63 passed (63)      # includes 6 new SE12 scan/rotation tests

$ cd packages/platform && pnpm exec vitest run src/releaseGate.test.ts
 Test Files  1 passed (1)
      Tests  6 passed (6)

$ pnpm run build
✓ built in 4.11s  (BUILD_EXIT:0)

$ node scripts/se12/scan-release.mjs
[se12-scan] files=3 ok=true findings=0
 Test Files  1 passed (1)
      Tests  1 passed (1)        # SCAN_EXIT:0

$ node scripts/se12/release-gate.mjs
[se12-gate] gate=BLOCKED missing=6
GATE_EXIT:1                       # publication blocked — no signed evidence
```

`release-scan.json`: 3 text artifacts scanned (index.html, assets/*.js,
assets/*.css), 0 findings. `release-gate.json`: BLOCKED with all 6 missing
requirements listed (no release evidence exists yet — correct default).

## Odbiór (acceptance)

- Fork PRs pass tests without secrets: CI declares `contents: read` only and
  no workflow step consumes secrets on `pull_request`; tests use fake
  credentials/fixtures (policy + `forkPrSecretPolicy` test). Real fork-PR run
  on GitHub is OPEN (no PR opened per task rules).
- After rotation the previous test key no longer works:
  - signing: old-key package fails `verifyPackage` with `KEY_MISMATCH` under
    the rotated trusted identity; old key cannot verify the new package (test,
    ephemeral keys only);
  - store: `update(id,{value})` re-encrypts — previous value no longer
    returned; `revoke(id,"rotation",…)` → `SECRET_REVOKED`, `exists=false`
    (tests).

## Próba negatywna (negative)

- Missing signature → release gate BLOCKED ("valid package signature") (test).
- Wrong environment (`fork-pr`, `main-ci`) → BLOCKED (test + real runner:
  environment 'main-ci' not the protected release environment).
- Failed secret scan / provenance / source offer / supply chain → BLOCKED
  (tests).
- Embedded credentials in artifacts → findings, scan gate fails, previews
  masked (tests).
- Real runner without `release-evidence.json` exits 1 (demonstrated above).

## Limitations / open gates

- Protected `release` GitHub environment, production signing key, release
  upload permissions and signed release evidence: **OPEN — maintainer
  decisions** (GitHub settings cannot be changed from this worktree).
- The scanner reads text artifacts; binary artifacts (e.g. `lh_adapter.wasm`)
  are skipped — binary strings extraction is a possible extension.
- Fork-PR behavior is asserted by workflow configuration and policy; an actual
  GitHub fork-PR run was not performed (no PRs opened per task rules).
