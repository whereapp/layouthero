# RS13 — Testy awarii K08

**Base:** `65236f3`.
**Wynik:** wstrzykiwanie awarii zapisu dziennika, indeksu checkpointów, zasobu i migracji; 100 deterministycznych rund z seedem i raportem każdej porażki.

## Co zmieniono

- `apps/web/src/storage/__tests__/mockIndexedDb.ts`: `MockFaultInjector` i pole `faultInjector` w `MockIndexedDbEnvironment`; hook `injectFault` w `MockIDBObjectStore.put`/`delete` zgłasza błąd transakcji (DOMException/błąd) przed zapisem, co powoduje abort transakcji i wycofanie wcześniejszych zapisów.
- `apps/web/src/storage/failureInjection.test.ts` (nowy): 100 rund z seedem `0x5eed0000 + round`, generator `mulberry32`, cztery rodzaje awarii:
  - `journal`: `put` do magazynu `journal` podczas commitu edycji (`journal: []`),
  - `checkpoint-index`: `put` do magazynu `checkpoints` podczas commitu edycji,
  - `asset`: `put` do `assets` albo `assetBlobs` podczas `putProjectAsset` nowego SVG,
  - `migration`: wyjątek w hooku `onBeforeStep`/`onAfterStep` na losowym kroku migracji (0–2) archiwum `archive-v0-doc-v0.lhproj`; dodatkowo wstrzyknięty błąd blokuje każdy późniejszy zapis.
- `docs/production-plan/evidence/RS13/rs13-report.json`: pełny raport 100 rund (wygenerowany testem z `RS13_REPORT_PATH`).

Każda runda zapisuje w raporcie: `round`, `seed`, `kind`, parametry (`targetStore`/`stepIndex`/`hook`/`fixture`), opis operacji, `lastConfirmedRevision`, `failureReturned`, `errorCode`, kanoniczny dokument `expectedBefore` i `actualAfter`, `zeroLossWithinBoundary` oraz `reproduction` z komendą `RS13_REPRO_SEED=<seed> ...`.

## Odbiór — 100 rund, zero strat poza jawną granicą trwałości

Wynik z [rs13-report.json](./rs13-report.json) (2026-12-19):

```json
{
  "generatedAt": "2026-12-19T16:58:02.512Z",
  "baseCommit": "65236f3",
  "totalRounds": 100,
  "passedRounds": 100,
  "failedRounds": 0,
  "kinds": ["asset", "checkpoint-index", "journal", "migration"]
}
```

Dla każdej rundy test sprawdza, że:
1. operacja z wstrzykniętą awarią zwróciła błąd (`failureReturned === true`, `errorCode` np. `IO_FAILURE`/`VALIDATION`);
2. `open(projectId)` po awarii zwraca rewizję równą `lastConfirmedRevision` i dokładnie ten sam kanoniczny dokument (`actualAfter === expectedBefore`);
3. `listProjects()` ma nadal tylko projekt bazowy z rewizją 2, `listTrash()` jest puste;
4. `listProjectAssets` zwraca ten sam zasób z identycznym SHA-256 i bajtami;
5. `listSharedAssets` ma jeden blob z licznikiem `projectCount: 1`, `trashCount: 0`;
6. dla awarii migracji bajty oryginalnego archiwum są identyczne (`originalDigest`), a nowy projekt nie powstał.

Granica trwałości jest jawna: potwierdzona jest ostatnia udana rewizja bazowa (2); nieudany zapis edycji/zasobu/migracji nie zmienia ani dokumentu, ani zasobów, ani liczników, ani kosza.

## Próba negatywna — seed, ostatnia potwierdzona rewizja i reprodukcja każdej porażki

- Każdy wiersz raportu ma `seed`, `lastConfirmedRevision`, `expectedBefore`/`actualAfter` i komendę reprodukcji, np.:
  `RS13_REPRO_SEED=1592590336 pnpm --filter web exec vitest run src/storage/failureInjection.test.ts`
- `failureInjection.test.ts` obsługuje `RS13_REPRO_SEED`: dla podanego seeda uruchamia tylko rundę odpowiadającą temu seedowi. Przykładowo `RS13_REPRO_SEED=1592262662` (runda 6, `journal`) uruchomiony ręcznie zakończył się `1 passed`.
- Gdy runda nie zwróci błędu albo stan po awarii różni się od `expectedBefore`, test przerywa się z etykietą zawierającą numer rundy, rodzaj awarii i parametry.

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web run lint
# exit 0

RS13_REPORT_PATH="$PWD/docs/production-plan/evidence/RS13/rs13-report.json" \
  pnpm --filter web exec vitest run src/storage/failureInjection.test.ts
# 1 file passed, 1 test passed (100 rund: passedRounds 100, failedRounds 0)

RS13_REPRO_SEED=1592262662 pnpm --filter web exec vitest run src/storage/failureInjection.test.ts
# 1 file passed, 1 test passed

pnpm run typecheck
# exit 0
```

## Ograniczenia i otwarte bramy

- Wszystkie awarie są wstrzykiwane w mocku IndexedDB (Vitest/jsdom), nie w prawdziwej przeglądarce ani na prawdziwym dysku. Awarie procesu, wyczerpanie miejsca w przeglądarce, uszkodzenie pliku IndexedDB na dysku i przeglądarki Firefox/WebKit pozostają **OPEN**.
- Zakres awarii obejmuje zapis dziennika, checkpointów, zasobu (`assets`/`assetBlobs`) i migracji; awarie odczytu i kompakcji nie są wstrzykiwane w tych 100 rundach (kompakcja ma osobne testy RS05). **OPEN** dla rozszerzenia macierzy.
- Naprawa/recovery po awarii w rundach korzysta z istniejącego odczytu i `open`; nie testowano pełnego UI recovery w przeglądarce. **OPEN**.
- Nie uruchamiano testów na prawdziwym sprzęcie ani w chmurze; nie aktualizowano wpisu w GitHub #2.
