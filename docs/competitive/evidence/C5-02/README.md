# C5-02 — Self-host, privacy and cost meters

Dowód dla `C5-02` (zadania nadrzędne `M5-02`, `M5-03`, metryki `K08`, `K13`, `K14`)
z [`docs/competitive/backlog.json`](../../backlog.json).

**Status: bramka automatyczna ZALICZONA** (wszystkie poniższe przebiegi rzeczywiste, 2026-12-19).
**K14 (walidacja komercyjna) wymaga panelu partnerskiego — nie jest tu claimowana** (patrz „Luki”).

## Kryteria akceptacji → dowody

| Kryterium | Dowód | Wynik |
|---|---|---|
| Optional self-host udokumentowany + restore drill | [`ops-report.md`](ops-report.md) / [`ops-report.json`](ops-report.json), [`restore-drill.json`](restore-drill.json) | build obrazu OK, `/healthz` + HEALTHCHECK `healthy`, zepsuta konfiguracja ≠ gotowość, `--network none` serwuje; drill `.lhproj`: rewizja 7, zasoby byte-identical, kopia uszkodzona/obcięta odrzucona (8/8 checks) |
| Lokalny offline bez wymuszonej telemetrii | [`privacy-cost-report.json`](privacy-cost-report.json) + `packages/provider/src/cost.test.ts` | skan runtime: 0 beaconów/analytics; broker offline: 0 wywołań `fetch`; zgoda endpointu wymagana przed siecią; nginx `access_log off` |
| Delete/export udokumentowane i przetestowane | `packages/secrets/src/c5-02-data-paths.test.ts`, istniejące `apps/web/src/storage` (68 testów) | `delete(id)`, nowe `deleteByScope` (tylko wskazany projekt/endpoint), export diagnostyki bez wartości/ciphertext/salt/IV; app: `exportBackup`/`parseRecoveryBundle`/`deleteProject` |
| SBOM istnieje | [`sbom.json`](sbom.json) (CycloneDX 1.5) | 486 komponentów: 16 workspace, 202 npm (11 prod / 191 dev), 268 cargo — z `pnpm -r list --json --depth Infinity` + `Cargo.lock`, licencje z zainstalowanych `package.json` |
| Redacted job cost counters; brak billing | [`cost-sample.json`](cost-sample.json) + `packages/provider/src/cost.ts`, `cost.test.ts` | liczniki per job/provider (czas, bajty, tokeny); syntetyczne sekrety (`sk-…`, `Bearer …`, `user:pass@`, `?api_key=`) redagowane w rekordach i błędach; 0 kluczy price/currency/amount/invoice/payment; `billing: "none"` |

## Pliki dowodów

- [`README.md`](README.md) — ten dokument
- [`ops-report.json`](ops-report.json) / [`ops-report.md`](ops-report.md) — drill self-host (Docker)
- [`selfhost-build.log`](selfhost-build.log) — końcówka logu `docker build`
- [`restore-drill.json`](restore-drill.json) — drill odtwarzania archiwum `.lhproj`
- [`sbom.json`](sbom.json) — SBOM CycloneDX 1.5 z rzeczywistych danych
- [`privacy-cost-report.json`](privacy-cost-report.json) — skany + wyniki suite'ów
- [`cost-sample.json`](cost-sample.json) — rzeczywiste liczniki brokera z syntetycznymi sekretami

Skrypty (wszystkie exit ≠ 0 przy porażce): [`scripts/c5-02/`](../../../../scripts/c5-02/)
`run-all.sh`, `generate-sbom.mjs`, `privacy-cost-report.mjs`, `selfhost-drill.mjs`,
`restore-drill.test.ts`, `cost-sample.test.ts`.

## Zmiany kodu (focused, bez nowych zależności)

- `packages/provider/src/cost.ts` (nowy): `JobCostMeter` — lokalne liczniki jobów
  (ok/failed, czas, bajty żądania/odpowiedzi, tokeny), okno 500 rekordów, sumy per provider;
  tylko usage, **żadnego billingu**; wszystkie pola tekstowe redagowane.
- `packages/provider/src/redact.ts` (nowy): ekstrakcja redagowania z brokera + nowe wzorce
  (`user:pass@` w URL, `?api_key=/token=` w query).
- `packages/provider/src/broker.ts`: wspólne `invoke()` mierzy każdy call (read/propose/apply/render),
  `getJobCostSnapshot()` / `resetJobCosts()`; `normalizeProviderError` redaguje message/details
  (wcześniej błędy mogły nieść sekrety w URL).
- `packages/provider/src/index.ts`: eksport `JobCostMeter`, typów i helperów redagowania.
- `packages/secrets/src/{types,store}.ts`: `deleteByScope(scope, projectId?, endpoint?)` —
  usuwanie ograniczone do wskazanego projektu/endpointu (M5-03.02), z walidacją zakresu.
- `docker/Dockerfile`: naprawa instalacji workspace'ów (drugi `pnpm install --frozen-lockfile`
  po `COPY` źródeł — wcześniej `tsc: not found`) + HEALTHCHECK na `127.0.0.1` (IPv6 `::1` fix).
- `docker/docker-compose.yml`: healthcheck na `127.0.0.1`.
- `.dockerignore` (nowy): bez niego kontekst buildu zawierał `target/` (~13 GB).
- Testy: `packages/provider/src/cost.test.ts` (14), `packages/secrets/src/c5-02-data-paths.test.ts` (5).

## Komendy i wyniki (2026-12-19)

```bash
pnpm --filter @layouthero/provider run test   # 98 passed (6 files), exit 0
pnpm --filter @layouthero/provider run lint   # tsc --noEmit, 0 errors
pnpm --filter @layouthero/secrets run test    # 41 passed (3 files), exit 0
pnpm --filter @layouthero/secrets run lint    # tsc --noEmit, 0 errors
pnpm --filter @layouthero/core run test       # 124 passed (7 files), exit 0
pnpm --filter @layouthero/core run lint       # tsc --noEmit, 0 errors
pnpm --filter web exec vitest run src/storage # 68 passed (3 files), exit 0 (read-only)
node scripts/c5-02/generate-sbom.mjs          # OK: 486 komponentów
node scripts/c5-02/privacy-cost-report.mjs    # overall=true, exit 0
node scripts/c5-02/selfhost-drill.mjs         # mode=full-image, overall=true, exit 0
```

`privacy-cost-report.mjs` uruchamia ponownie wszystkie suite'y + drill + cost-sample
i niezależnie weryfikuje redaction w `cost-sample.json` (0 wycieków, 0 kluczy billing).

## Luki / do wykonania przez człowieka

1. **K14 — walidacja komercyjna**: 5 partnerskich trialów, powroty i płatne use-case'y —
   wymaga ludzi; ten dowód nie claimuje K14. „No billing” jest zweryfikowane w kodzie.
2. **SBOM**: 45 komponentów npm ma `NOASSERTION` (brak pola `license` w zainstalowanym
   `package.json`, w tym workspace'y bez pola license) — do uzupełnienia przy audycie licencji;
   nic nie zostało wymyślone.
3. **M5-03 open items**: T-03 (SSRF blocklist) i T-12 (`block()` vs `check()`) pozostają
   otwarte zgodnie z `docs/security/THREAT-MODEL.md` — poza zakresem C5-02.
4. Drill self-host nie obejmuje TLS/reverse-proxy ani trwałych wolumenów (brak bazy po stronie
   serwera — local-first); odzyskiwanie danych pokrywa drill `.lhproj` + istniejące testy
   recovery bundle w `apps/web/src/storage`.
