# SE01 — Rejestr pochodzenia (provenance register)

Card: `docs/production-plan/v4/SE.md` §SE01 · M5-03 · P0 · Alfa
Base SHA: `65236f3` (branch `m2-01-layout-fill`), work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/quality/src/provenance.ts` — framework-free provenance module:
  - `parsePnpmLock` (lockfileVersion 9 subset parser: importers, packages, snapshots),
    `parseCargoLock` (name/version/source/checksum).
  - `APPROVED_SPDX` distribution allowlist (AGPL-compatible permissive licenses +
    `OFL-1.1` for bundled fonts as separate works; rationale in code comment).
  - `evaluateLicense` — approves only expressions whose every SPDX leaf is on the
    allowlist; `NOASSERTION`, empty and unknown licenses are unresolved.
  - `shippingNpmKeys` — prod/dev classification by walking importer prod deps
    through lockfile snapshots (dev-only transitives are not shipping).
  - `buildProvenanceRegister` — one record per component (workspace code, npm
    packages, Rust crates, repo materials) with author, version, license,
    distribution place and integrity hash.
  - `buildDistributionManifest` / `evaluateProvenance` — unresolved components are
    excluded from distribution; any unresolved **shipping** component fails the gate.
- `scripts/se01/build-provenance.mts` — builds the register from the real
  `pnpm-lock.yaml` + `Cargo.lock`. Licenses come from installed `package.json`
  manifests and cached crate `Cargo.toml` files (never invented). Shipping crate
  graph from `cargo tree --locked -e normal` (wasm32 `lh-adapter` + host `lh-cli`).
  Repo asset scan (fonts/graphics/svg) must be covered by material records.
  Exits non-zero on unresolved shipping rights → CI fails on unknown licenses.
- `.github/workflows/ci.yml` — new `provenance` job runs the script after
  `pnpm install --frozen-lockfile` and `cargo fetch --locked`.
- License recording fix found by the gate: 13 workspace `package.json` files had
  no `license` field; added `"license": "AGPL-3.0-only"` consistent with
  LICENSING.md (decision of 17 December 2026). No license change — recording only.
- Generated artifacts: `docs/security/provenance-register.json`,
  `docs/security/distribution-manifest.json`.

## Commands actually run (real outputs)

```
$ cd packages/quality && pnpm exec vitest run src/provenance.test.ts
 Test Files  1 passed (1)
      Tests  10 passed (10)

$ node scripts/se01/build-provenance.mts
[se01] entries=495 shipping=151 approvedShipping=151 excluded=103 assets=255
[se01] OK: docs/security/provenance-register.json + distribution-manifest.json

$ cd packages/quality && pnpm exec tsc --noEmit
(no errors)
```

First script run (before the license-field fix) failed exactly as designed:
13 workspace packages reported `NOASSERTION` and the gate exited non-zero.

## Inputs

- `pnpm-lock.yaml` (lockfileVersion 9.0), `Cargo.lock` (268 crates).
- Installed manifests under `node_modules/.pnpm` (after `pnpm install --frozen-lockfile --offline`).
- Crate manifests: workspace `benchmarks/native/*/Cargo.toml` (all carry
  `license = "AGPL-3.0-only"`) and `~/.cargo/registry/src/*/…/Cargo.toml`.
- `cargo tree --locked -e normal --prefix none --target wasm32-unknown-unknown -p lh-adapter`
  and `… -p lh-cli` (host).
- Repo asset scan: 255 binary/vector asset files.

## Odbiór (acceptance)

For every release component the register points to a record with author, version,
license and distribution place: 151 shipping components, all approved
(`approvedShipping=151`). Test `Odbiór: every release component has a record…`
asserts the fields for npm, crate, workspace and material records, and that
dev-only / target-gated components are recorded but not in the distribution manifest.

## Próba negatywna (negative)

- Unknown license (`NOASSERTION`) on a shipping npm package → excluded from the
  distribution manifest and gate fails (test + real first run).
- Incompatible license (`GPL-2.0-only`) on a shipping crate → gate fails (test).
- Unregistered font file in the repo scan → unresolved material until a reviewed
  record exists (test).
- Real data: 103 excluded entries = 57 target-gated crates without cached sources
  on this host (windows/apple/android — outside the shipping graph), 45 optional
  platform-specific npm binaries not installed on this platform (dev-only),
  1 benchmark evidence artifact (`benchmarks/m0/openpencil/evidence`, origin
  unasserted, marked not-shipping). None are in the shipping set.

## Materials findings

- Bundled fonts (embedded into the native text engine via `include_bytes!`):
  Inter-Regular.ttf, NotoSansHebrew-Regular.ttf, Amiri-Regular.ttf — all OFL-1.1
  with license texts and copyright notices beside the files
  (`benchmarks/native/text/fonts/*.txt`). Recorded with authors from the notices.
- Web app references `Inter, Geist` by font-family name only; no web font files
  are bundled at this revision. Bundling them later requires provenance records.
- Starter kit templates (`apps/web/src/kits`), design references and evidence
  screenshots are original whereapp material under AGPL-3.0-only.

## Limitations / open gates

- Crate licenses are read from the local cargo registry cache; crates not cached
  on the build host stay `NOASSERTION` and are excluded. CI runs `cargo fetch
  --locked` first so the full lockfile is cached; target-gated crates outside the
  shipping graph remain excluded by design.
- The SPDX allowlist is an engineering policy for this card; formal legal review
  of distribution policy remains **OPEN — pending maintainer/legal approval**.
- No release publication was performed; this card only gates it.
- `cargo audit` advisory review is a separate existing CI job (unchanged).

## Integration correction (2026-12-19, coordinator)

On the integration branch the gate failed in a developer checkout: the asset scan walked the file system and picked up 3 git-ignored local files under `benchmarks/m0/openpencil/artifacts/`. The scan now uses `git ls-files`, so only tracked files count and the result matches a clean CI checkout. Rerun after the fix: `node scripts/se01/build-provenance.mts` exit 0, `entries=495 shipping=151 approvedShipping=151 excluded=103 assets=255`.
