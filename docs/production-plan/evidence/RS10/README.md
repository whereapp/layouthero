# RS10 — Atomowy import `.lhproj`

**Zadanie:** `RS10` (M2-02, wymaga RS07). **Wynik:** dwukrotny import tej samej paczki daje dwa niezależne projekty; przerwanie transakcji po zapisie ostatniego zasobu nie zostawia projektu, śmieci ani zasobów.

## Co sprawdzono

Import w `apps/web/src/storage/indexedDbRepository.ts` (`importProjectArchive`) działa tak:

1. Dekoduje i waliduje paczkę oraz dokument (`validateStrict`) przed jakimkolwiek zapisem.
2. Przygotowuje i sprawdza zasoby w pamięci przed utworzeniem wpisu projektu.
3. Zapisuje projekt, checkpoint, historię, dziennik i zasoby w jednej transakcji IndexedDB (`createProject`). Transakcja nadaje docelowe klucze `assets/<projectId>:<sha256>`; przy błędzie lub `transaction.abort()` IndexedDB wycofuje wszystkie zapisy, więc nie zostają dane tymczasowe ani osierocone zasoby.

Nie ma osobnego trwałego magazynu tymczasowego — sprawdzenie odbywa się w pamięci, a docelowe ID i zapis powstają dopiero w atomowej transakcji.

## Dowód przeglądarkowy

Plik [playwright.mjs](./playwright.mjs) (Chromium, czysty profil, `apps/web/dist`) importuje dwukrotnie [rs07-roundtrip.lhproj](../RS07/rs07-roundtrip.lhproj) z ekranu Projektów i czyta zawartość IndexedDB (`layouthero-checkpoints`):

- **`double-import-separate-projects`** — po dwóch importach: 2 projekty o różnych `projectId` i `documentId` (oba `RS07 Roundtrip`, 1 ścieżka, 11 węzłów, 6 tokenów, 1 komponent), 2 zasoby z kluczami `assetKey = projectId:sha256` należące do właściwych projektów, 0 wpisów w koszu; SHA-256 bajtów każdego zasobu zgadza się z manifestem i `asset_ref` węzła. Zrzut: [rs10-01-double-import.png](./screenshots/rs10-01-double-import.png).
- **`delete-first-keeps-second`** — usunięcie pierwszego projektu (do kosza i trwale) usuwa tylko jego zasób; drugi projekt i jego zasób zostają w IndexedDB, otwarcie projektu pokazuje warstwy przed i po przeładowaniu strony. Zrzut: [rs10-02-after-delete-first.png](./screenshots/rs10-02-after-delete-first.png).

Pełny zrzut stanu IndexedDB i warstw: [rs10-report.json](./rs10-report.json) (`ok: true`, 2/2 kroki `passed`, brak błędów konsoli, błędów strony, nieudanych żądań HTTP i żądań zewnętrznych).

## Próba negatywna — błąd po ostatnim zasobie

Test `apps/web/src/storage/archiveImport.test.ts` → `RS10 atomic .lhproj import` → `rolls back project and asset writes when the transaction aborts after the last asset`:

- `onBeforeCommit` przerywa transakcję po zapisaniu wszystkich zasobów (hook wykonuje się po `writePreparedAssets` wewnątrz `createProject`, przed commitem);
- `importProjectArchive` zwraca błąd (`TRANSACTION_ABORTED`/`IO_FAILURE`);
- po próbie: `listProjects()` = `[]`, `listTrash()` = `[]`, `listProjectAssets("proj-rs10-abort")` = `{ assets: [], rejected: [] }`, `open("proj-rs10-abort")` kończy się błędem;
- katalog/IndexedDB jest bez zmian.

Test `imports the same package twice as separate projects and keeps both projects' assets intact` używa paczki z dwoma zasobami (SVG + PNG) i potwierdza, że każdy projekt ma oba zasoby po imporcie, a usunięcie pierwszego nie wycina zasobów drugiego.

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/assets.test.ts
# 44 passed

pnpm --filter web exec vitest run src/storage/archiveImport.test.ts
# 5 passed (3 RS07 + 2 RS10)

pnpm --filter web exec vitest run \
  src/routes/projectsArchive.test.tsx \
  src/routes/designArchive.test.tsx \
  src/routes/designAssets.test.tsx \
  src/kits/starterKits.test.ts
# 9 passed

pnpm run typecheck
pnpm --filter web run build

node docs/production-plan/evidence/RS07/playwright.mjs
# ok: true, 4/4 kroki passed

node docs/production-plan/evidence/RS10/playwright.mjs
# ok: true, 2/2 kroki passed
```

## Ograniczenia

- Zrzut IndexedDB w `rs10-report.json` zawiera metadane projektów, skróty dokumentów, klucze i SHA-256 zasobów; nie zapisuje pełnych bajtów dokumentu (są w `rs07-report.json`/`rs10-report.json` jako wyliczone skróty, a pełne porównanie treści robi test `archiveImport.test.ts`).
- Przerwanie transakcji jest symulowane hakiem `onBeforeCommit` w testach jednostkowych (mock IndexedDB); w przeglądarce nie ma wstrzykiwania awarii.
- Nie aktualizowano wpisu w GitHub #2; wymagany komentarz: `RS10 DONE — atomowy import .lhproj, dwukrotny import bez mieszania projektów/zasobów, rollback po błędzie po ostatnim zasobie; dowód docs/production-plan/evidence/RS10/README.md; następne PF20`.
