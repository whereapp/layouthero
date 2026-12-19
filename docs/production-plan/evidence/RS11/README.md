# RS11 — Współdzielone zasoby

**Base:** `65236f3`.
**Wynik:** liczniki użyć zasobów między projektami, koszem i zachowanymi rewizjami oraz atomowy przegląd referencji usuwający nieużywane blobki.

## Co zmieniono

- `apps/web/src/storage/types.ts`: `SHARED_ASSET_SCHEMA_VERSION = 1`, typy `StoredAssetBlobRecord`, `AssetRevisionReference`, `StoredAssetReferenceRecord`, `SharedAssetSummary`, `AssetReferenceReviewResult` oraz opcja `onBeforeAssetReferenceReviewCommit` w `IndexedDbRepositoryOptions`.
- `apps/web/src/storage/indexedDbRepository.ts`:
  - IndexedDB `IDB_VERSION = 6`; nowe magazyny `assetBlobs` (klucz `sha256`, kanoniczne bajty zasobu) i `assetRefs` (klucz `sha256`, liczniki użyć).
  - `writePreparedAssets` i `putSharedAssetBlobInStore` zapisują blob kanoniczny razem z dotychczasowym rekordem `assets` projektu (`projectId:sha256`), więc dotychczasowe klucze i testy RS07/RS10 pozostają bez zmian.
  - `refreshAssetReferencesTx` skanuje projekty, kosz, checkpointy, historię (past/future) i nazwane punkty; buduje `assetRefs` (`projectCount`, `trashCount`, `revisionCount`, `totalCount`, listy `projects`/`trash`/`revisions`) i usuwa blobki z `totalCount === 0`. Brakujące blobki uzupełnia z rekordów `assets`.
  - Odświeżanie liczników jest częścią tej samej transakcji `readwrite` co `commit`, `deleteProject`, `duplicateProject`, `moveProjectToTrash`, `restoreProjectFromTrash`, `deleteTrashedProject`, `putProjectAsset`, `deleteProjectAsset`; w `commit` jest szybka ścieżka pomijająca pełny skan, gdy projekt nie ma żadnych zasobów ani `asset_ref`.
  - Nowe publiczne `reviewAssetReferences()` (jeden `readwrite` przez wszystkie magazyny, hook `onBeforeAssetReferenceReviewCommit` przed commitem) i `listSharedAssets()` (odczyt `assetBlobs` + `assetRefs`).
- `apps/web/src/storage/sharedAssets.test.ts` (nowy): testy liczników, rewizji, przerwanego przeglądu i usuwania osieroconego bloba.

## Odbiór — test liczników

Test `RS11 shared asset references` → `tracks usage across projects, trash and restore, and removes the blob only after the last reference`:

1. Dwa projekty tworzone z tym samym obrazem SVG: w `assetBlobs` jest **1 klucz** (`sha256`), `references` ma `projectCount: 2`, `trashCount: 0`, `totalCount: 2`, `blobPresent: true`.
2. Przeniesienie pierwszego projektu do kosza: `projectCount: 1`, `trashCount: 1`, `projects: [drugi]`, `trash: [pierwszy]`; blob nadal obecny, drugi projekt ma swoje bajty i SHA-256, a kosz można odtworzyć (`restoreProjectFromTrash` przywraca zasób o zgodnym SHA-256).
3. Ponowne przeniesienie do kosza i trwałe usunięcie: blob i licznik drugiego projektu pozostają (`projectCount: 1`, `trashCount: 0`).
4. Usunięcie drugiego projektu: `listSharedAssets() == []`, `assetBlobs == []`, `assetRefs == []`.

Test `keeps a blob while a retained revision references it and releases it when revisions are gone`:
- commit z węzłem `asset_ref` → checkpoint rewizji zawiera referencję;
- usunięcie rekordu `assets` projektu (`deleteProjectAsset`) przy zachowanym nazwanym punkcie i checkpointcie: `projectCount: 0`, `revisionCount >= 2` (checkpoint + nazwany punkt), blob nadal obecny;
- commit bez nazwanego punktu i bez `asset_ref` (limit checkpointów 2): stare rewizje wypadają, `revisionCount` spada do 0, blob jest usuwany (`listSharedAssets() == []`, `assetBlobs == []`).

## Próba negatywna — przerwany przegląd referencji niczego nie usuwa

Test `interrupted reference review removes nothing and keeps every raw record`:
- przygotowany projekt z zasobem, osierocony blob `abab…` i nieaktualny licznik w `assetRefs` dla nieistniejącego projektu;
- zapisany zrzut surowych rekordów `assetBlobs`, `assetRefs`, `projects`, `assets` (klucze i wartości);
- `onBeforeAssetReferenceReviewCommit` wywołuje `transaction.abort()` przed commitem;
- `reviewAssetReferences()` zwraca błąd (`TRANSACTION_ABORTED`/`IO_FAILURE`), hook wywołany raz, **wszystkie** surowe rekordy i klucze są identyczne ze zrzutem (osierocony blob i stary licznik nadal są w magazynie);
- kolejne wywołanie bez przerwania usuwa osierocony blob (`removedBlobs: ["abab…"]`), zachowuje używany blob i licznik (`keptBlobs` zawiera jego SHA-256).

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web run lint
# exit 0

pnpm --filter web exec vitest run src/storage/sharedAssets.test.ts src/storage/storage.test.ts
# 2 files passed, 63 tests passed (3 sharedAssets + 60 storage)

pnpm --filter web exec vitest run src/storage/archiveMigrations.test.ts src/storage/archiveImport.test.ts src/storage/sharedAssets.test.ts src/storage/failureInjection.test.ts src/routes/projectsArchive.test.tsx src/routes/designArchive.test.tsx
# 6 files passed, 18 tests passed

pnpm run typecheck
# exit 0
```

## Ograniczenia i otwarte bramy

- **Częściowa deduplikacja:** blob kanoniczny w `assetBlobs` jest współdzielony między projektami, ale każdy projekt nadal przechowuje własny rekord w `assets` (`projectId:sha256`) z tymi samymi bajtami — dla zgodności z RS07/RS10 i dotychczasowych testów. Pełne usunięcie duplikacji bajtów per projekt wymaga osobnej migracji magazynu i testów w przeglądarce: **OPEN**.
- `reviewAssetReferences()` nie jest automatycznie uruchamiane przy każdym otwarciu aplikacji; przegląd jest wywoływany przez kod magazynu przy operacjach na zasobach/projektach oraz jawnie przez API. Okresowy przegląd w tle i UI pozostają **OPEN**.
- Testy działają na mocku IndexedDB w Vitest; sprawdzenie w prawdziwej przeglądarce (IndexedDB v5→v6 upgrade, quota) nie zostało uruchomione w tej rundzie — **OPEN**.
- Nie uruchamiano testu Playwright RS10 dla importu dwóch paczek po zmianie schematu; `storage.test.ts` i `archiveImport.test.ts` przechodzą. Bramka przeglądarkowa **OPEN**.
- Nie aktualizowano wpisu w GitHub #2.
