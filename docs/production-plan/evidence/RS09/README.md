# RS09 — Nowszy format

**Base:** `65236f3`.
**Wynik:** sprawdzanie wersji i wymaganych funkcji przed deserializacją dokumentu, komunikat o aktualizacji i zachowanie oryginału, blokada zapisu stratnego i migracji w dół.

## Co zmieniono

- `packages/core/src/migrations.ts`: `inspectRawDocumentForNewerFormat`, `readRequiredFeatures`, `createNewerFormatNotice` — odczyt wersji i funkcji z surowego JSON/manifestu bez pełnej deserializacji treści dokumentu.
- `packages/core/src/archive.ts`: `unpackArchive`/`unpackArchiveBytes` sprawdzają wersję archiwum i `required_features` przed parsowaniem dokumentu; zwracają `newerFormat` z `preserveOriginal: true`, `updateRequired: true`, `downgrade: "forbidden"` i komunikatem `Update LayoutHero...`. `packArchive` odmawia zapisu dokumentu z przyszłą wersją lub nieznanymi funkcjami (`Refusing to save lossily`).
- `packages/core/src/index.ts`: `parseDocumentJson`, `validate`, `migrateWithBackup` zwracają `UNSUPPORTED_VERSION` + `newerFormat` dla przyszłego dokumentu; brak automatycznej migracji w dół.
- `apps/web/src/storage/types.ts`, `indexedDbRepository.ts`: nowy kod błędu `UNSUPPORTED_NEWER_FORMAT`; `importProjectArchive` zwraca go z `details.newerFormat` i `preserveOriginal`; nie powstaje projekt ani zasób.
- `apps/web/src/hooks/useProjects.ts`, `routes/Projects.tsx`: po odmowie importu pokazany jest komunikat po polsku i przycisk `Zachowaj oryginalny plik (<nazwa>)` pobierający dokładne bajty wejściowe; `clearPreservedOriginal`.
- `apps/web/src/routes/Design.tsx`: import nowszego pliku w Design powiadamia `Import failed: <message>`.
- Fixture: `packages/core/src/__fixtures__/archive-v2-doc-v2.lhproj`, `archive-v1-required-feature-future.lhproj`, `archive-v1-doc-required-feature-future.lhproj`.

## Odbiór — test

[rs09-report.json](./rs09-report.json) (wygenerowany testem `format-migrations.test.ts`, env `RS09_REPORT_PATH`):

- **`futureArchive`**: `archive-v2-doc-v2.lhproj` → błąd `Unsupported archive_version 2; this build supports version 1.` oraz komunikat o nowszej wersji z `preserveOriginal: true`, `downgrade: "forbidden"`, wykryte `archive_version: 2`, `format_version: 2`, funkcje `document.format.2`, `future-layers-v2`.
- **`requiredFeatureArchive`**: `archive-v1-required-feature-future.lhproj` → błąd `Unsupported required features: future-layers-v2.` (wykryte przed utworzeniem projektu).
- **`packFuture`**: `packArchive` dla dokumentu `format_version: 2` → `ok: false`, `Refusing to save lossily`, `newerFormat.downgrade: "forbidden"`.
- **`migrateFuture`**: `migrateWithBackup` dla przyszłego dokumentu → `ok: false`, `Unsupported format version: 2`.
- `format-migrations.test.ts` potwierdza też, że inspekcja surowego JSON nie wywołuje deserializacji dokumentu (uszkodzone ciało dokumentu przy znanej nowszej wersji nadal daje komunikat o nowszym formacie).
- `archiveMigrations.test.ts` → `refuses a future archive with an update notice and creates no project or asset`: 3 fixture, każdy `UNSUPPORTED_NEWER_FORMAT`, `details.preserveOriginal === true`, `details.updateRequired === true`, `details.downgrade === "forbidden"`, bajty wejściowe bez zmian, `listProjects() == []`, `listTrash() == []`.
- `archiveMigrations.test.ts` → `blocks saving a future document and leaves the existing project unchanged`: `commit` z `format_version: 2` zwraca `VALIDATION`, istniejący projekt i dokument bez zmian.
- `projectsArchive.test.tsx` → `refuses a newer-format archive with an update message and keeps the original file available`: UI pokazuje komunikat o aktualizacji i przycisk zachowania oryginalnego pliku; kliknięcie pobiera plik o identycznych bajtach (nazwa i zawartość sprawdzone).
- `designArchive.test.tsx`: import bieżącego archiwum w Design działa bez regresji.

## Próba negatywna — blokada zapisu stratnego i migracji w dół

- `packArchive` odrzuca dokument przyszłej wersji i nieznane `required_features` (nie zapisuje stratnie).
- `parseDocumentJson`/`validate`/`migrateWithBackup` odrzucają przyszłą wersję z kodem `UNSUPPORTED_VERSION` i `newerFormat.downgrade: "forbidden"`; brak ścieżki automatycznej migracji w dół.
- `commit` w magazynie odrzuca taki dokument przed transakcją zapisu.
- Oryginalny plik pozostaje dostępny w UI (przycisk pobrania) i nie jest modyfikowany w pamięci.

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter @layouthero/core exec vitest run src/format-migrations.test.ts src/assets.test.ts src/index.test.ts
# 82 passed (7 format-migrations)

pnpm --filter web exec vitest run src/storage/archiveMigrations.test.ts src/storage/archiveImport.test.ts src/storage/sharedAssets.test.ts src/storage/failureInjection.test.ts src/routes/projectsArchive.test.tsx src/routes/designArchive.test.tsx
# 6 files passed, 18 tests passed

pnpm run typecheck
# exit 0
```

## Ograniczenia i otwarte bramy

- Komunikaty w `newerFormat.message` są po angielsku w rdzeniu; UIProjects pokazuje polski komunikat i przycisk pobrania oryginału, a Design pokazuje angielski tekst rdzenia. Ujednolicenie języka komunikatów poza zakresem tej karty; **OPEN** dla decyzji produktowej.
- Sprawdzenie w prawdziwej przeglądarce (Playwright/Chromium, pobranie pliku) nie zostało uruchomione; test UI sprawdza przycisk i pobranie w jsdom. Bramka przeglądarkowa **OPEN**.
- Nie aktualizowano wpisu w GitHub #2.
