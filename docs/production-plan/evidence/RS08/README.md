# RS08 — Migracje formatu

**Base:** `65236f3` (`Snapshots C2–C7 and M7–M9 local work before V4 fan-out`).
**Wynik:** potok migracji archiwum i dokumentu na kopii z plikami każdej obsługiwanej wersji.

## Co zmieniono

- `packages/core/src/migrations.ts` (nowy): stałe wersji (`CURRENT_ARCHIVE_VERSION = 1`, `CURRENT_DOCUMENT_FORMAT_VERSION = 1`), lista funkcji (`SUPPORTED_FORMAT_FEATURES`), `computeRequiredFeatures`, `readRequiredFeatures`, `listUnsupportedFeatures`, `createNewerFormatNotice`, `inspectRawDocumentForNewerFormat`, `normalizeLegacyV0DocumentRaw`.
- `packages/core/src/archive.ts`: `packArchive`/`unpackArchive`/`unpackArchiveBytes` obsługują archiwum w wersji 0 (`archive_version: 0`) i dokument formatu 0; każdy krok działa na kopii danych wejściowych (`Uint8Array` i obiektów), a oryginalne bajty nie są modyfikowane. Kroki: `archive:verify-v0`, `document:0->1`, `archive:0->1`, `archive:verify-v1`, `archive:recompute-v1-manifest`. Wynik zawiera `migrated` i `migrations`.
- `packages/core/src/index.ts`: walidacja/migracja dokumentu (`validateDocumentStructure`, `decodeDocumentValue`, `migrateWithBackup`, `parseDocumentJson`) normalizuje format 0 na kopii i sprawdza wymagane funkcje; eksport nowych symboli.
- `packages/core/src/types.ts`: `AssetManifest.required_features?: string[]`.
- `packages/core/src/__fixtures__/`: pliki `.lhproj` każdej kombinacji `archive_version` 0/1 × `format_version` 0/1 oraz fixture przyszłych wersji dla RS09; generator: `docs/production-plan/evidence/RS08/generate-fixtures.mjs`.
- `apps/web/src/storage/types.ts`, `indexedDbRepository.ts`: `importProjectArchive` przyjmuje `migrationOptions` (`onBeforeStep`/`onAfterStep`) i zwraca `archiveMigrations`; przerwanie w hooku kończy się błędem `VALIDATION` przed utworzeniem projektu.
- `apps/web/src/storage/archiveMigrations.test.ts` (nowy): testy magazynu (najstarszy fixture, powtórny import, przerwanie na każdym kroku).
- `apps/web/src/routes/projectsArchive.test.tsx`: test UI importu najstarszego fixture.

## Macierz migracji

Plik [rs08-matrix.json](./rs08-matrix.json) wygenerowany testem `format-migrations.test.ts` (env `RS08_MATRIX_PATH`):

| Fixture | Kroki | `migrated` | Wynik |
| --- | --- | --- | --- |
| `archive-v0-doc-v0.lhproj` | `archive:verify-v0`, `document:0->1`, `archive:0->1` | `true` | archiwum 1, dokument 1, rewizja 2 |
| `archive-v0-doc-v1.lhproj` | `archive:verify-v0`, `archive:0->1` | `true` | archiwum 1, dokument 1 |
| `archive-v1-doc-v0.lhproj` | `archive:verify-v1`, `document:0->1`, `archive:recompute-v1-manifest` | `true` | archiwum 1, dokument 1 |
| `archive-v1-doc-v1.lhproj` | `[]` | `false` | bez zmian |

Wszystkie cztery wiersze dają ten sam kanoniczny dokument (`canonicalDigestMatches: true`, SHA-256 `3e5ee49d…cec99`).

## Odbiór — test

- `format-migrations.test.ts` → `migrates the oldest fixture to the current version and every supported version to identical content`: najstarszy plik przechodzi do bieżącej wersji, zachowuje `asset_ref` i zasób; drugi import tego samego pliku daje identyczny dokument i nie zmienia treści.
- `archiveMigrations.test.ts` → `imports the oldest fixture, keeps assets, and repeated imports keep identical content`: import przez `importProjectArchive`, ponowny import, import bieżącego pliku (`archiveMigrations: []`), ponowne otwarcie po reloadzie; treść po normalizacji ID identyczna, zasoby zgodne z manifestem.
- `projectsArchive.test.tsx`: import najstarszego fixture w UI tworzy projekt.

## Próba negatywna — przerwanie na każdym kroku

[rs08-interruptions.json](./rs08-interruptions.json) ma 6 wierszy dla `archive-v0-doc-v0.lhproj` (hook `before`/`after` × 3 kroki). Dla każdego wiersza:
- hook rzuca wyjątek, `unpackArchiveBytes` zwraca błąd, `completedSteps` pokazuje kroki wykonane wcześniej;
- `sha256` i bajty oryginalnego bufora są identyczne przed i po (test `format-migrations.test.ts` → `interruption at every migration step leaves the original bytes unchanged`);
- w magazynie `archiveMigrations.test.ts` → `interruption at every migration step leaves storage empty and original bytes unchanged`: 6 prób, każda kończy się `VALIDATION`, `listProjects() == []`, `listTrash() == []`, brak projektu, bajty oryginału bez zmian.

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter @layouthero/core exec vitest run src/format-migrations.test.ts src/assets.test.ts src/index.test.ts
# 3 files passed, 82 tests passed (44 assets + 7 format-migrations + 31 index)

pnpm --filter web exec vitest run src/storage/archiveMigrations.test.ts src/storage/archiveImport.test.ts src/storage/sharedAssets.test.ts src/storage/failureInjection.test.ts src/routes/projectsArchive.test.tsx src/routes/designArchive.test.tsx
# 6 files passed, 18 tests passed

pnpm run typecheck
# exit 0
```

Uwaga: testy UI `projectsArchive.test.tsx` wypisują ostrzeżenia React `act(...)` w konsoli, ale przechodzą (`passed`).

## Ograniczenia i otwarte bramy

- Fixture v0 są syntetyczne (wygenerowane `generate-fixtures.mjs` z realnego dokumentu i układu sprzed wersjonowania); nie ma w repozytorium archiwalnego pliku z prawdziwej starszej wersji LayoutHero.
- Sprawdzenie w prawdziwej przeglądarce (Playwright/Chromium) dla importu v0 nie zostało uruchomione w tej rundzie; testy UI działają w jsdom, a testy formatu w Vitest. Bramka przeglądarkowa pozostaje **OPEN**.
- Brak migracji w dół: format 0→1 jest jednokierunkowy (zgodnie z RS09).
- Nie aktualizowano wpisu w GitHub #2 (dozwolone: tylko pliki repozytorium).
