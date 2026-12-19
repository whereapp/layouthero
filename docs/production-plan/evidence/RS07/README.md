# RS07 — Pełne `.lhproj`, eksport, czyszczenie i import

**Zadanie:** `RS07` (M2-02). **Wynik:** pełny manifest i atomowy import z walidacją przed utworzeniem projektu.

## Co zmieniono

- `packages/core/src/archive.ts`, `packages/core/src/types.ts`, `packages/core/src/index.ts`
  - Manifest `.lhproj` ma `archive_version: 1`, `format_version`, skrót `document.json` (`sha256`, `byte_size`, identyfikatory, tytuł, rewizja), skrót tokenów, zależności (`assets`, `components`, `tokens` + `sha256`) i zasoby po SHA-256.
  - `packArchive()` sprawdza obecność wpisu manifestu, rozmiar i SHA-256 bajtów każdego zasobu, a potem zwraca gotowe wpisy i bajty kontenera.
  - `unpackArchive()`/`unpackArchiveBytes()` odrzucają niekompletną paczkę: brak `archive_version`, niezgodny skrót dokumentu, tokenów lub zależności, brak zasobu wskazanego w manifeście lub w dokumencie, nieznany/zdublowany wpis i uszkodzony kontener.
  - Dodano `encodeArchiveBytes()` i `decodeArchiveBytes()` dla dotychczasowego formatu długości-prefiksowanego.
- `apps/web/src/storage/indexedDbRepository.ts`, `projectSession.ts`, `types.ts`
  - Nowe `importProjectArchive()`: najpierw dekoduje i waliduje paczkę oraz dokument przez `validateStrict()`, potem przygotowuje zasoby i tworzy projekt w jednej transakcji `createProject()` z nowymi `project_id`/`document_id`. Przy błędzie nie powstaje wpis projektu ani zasoby.
  - Zasoby są zapisywane pod nowym projektem z kluczem `projectId:sha256`, więc nie mieszają się z istniejącymi projektami.
- `apps/web/src/hooks/useProjects.ts`, `apps/web/src/routes/Projects.tsx`
  - Przycisk **Importuj .lhproj** i ukryte pole pliku na liście projektów; błąd pokazuje się w banerze `role="alert"`, bez tworzenia projektu.
- `apps/web/src/routes/Design.tsx`, `apps/web/src/routes/ProjectDesign.tsx`
  - Import `.lhproj` w Design nie zapisuje już dokumentu tylko w pamięci. Tworzy trwały projekt przez `session.importArchiveAsNewProject()`, przechodzi do niego i pokazuje komunikat `Imported .lhproj: <tytuł> (<n> assets)`.
- `apps/web/src/components/ImportWizard.tsx`
  - Limit rozmiaru `.lhproj` to `MAX_ARCHIVE_BYTES` (100 MB), a nie limit pojedynczego zasobu.
- `apps/web/src/kits/starterKits.ts`, `apps/web/src/routes/Design.tsx`, `apps/web/src/routes/designAssets.test.tsx`
  - Dostosowano do asynchronicznego `packArchive()` i nowego manifestu.

## Dowód przeglądarkowy

Plik [playwright.mjs](./playwright.mjs) uruchamia aplikację z `apps/web/dist` w czystym profilu Chromium i wykonuje:

1. Utworzenie projektu z szablonu `kit-saas` (6 tokenów, komponent `comp-saas-btn`, 1 zasób SVG) → ekran Design.
2. Kliknięcie **Export .lhproj** i zapis [rs07-roundtrip.lhproj](./rs07-roundtrip.lhproj) (12 068 B, SHA-256 `3e277c3b3613b1fc37948c0b7bc701eec577620acdf536c3949b761dea95df19`).
3. Przeniesienie projektu do kosza i trwałe usunięcie; IndexedDB ma 0 projektów i 0 zasobów ([rs07-01-cleared.png](./screenshots/rs07-01-cleared.png)).
4. Próba importu przyciętej paczki (12059 B): baner `Nieprawidłowe dane projektu.`, nadal 0 projektów i 0 zasobów ([rs07-02-incomplete-rejected.png](./screenshots/rs07-02-incomplete-rejected.png)).
5. Import poprawnego archiwum: powstaje projekt `RS07 Roundtrip` ([rs07-03-imported-projects.png](./screenshots/rs07-03-imported-projects.png)).
6. Porównanie dokumentu przed eksportem i po imporcie ([rs07-diff.json](./rs07-diff.json)):
   - jedyne różnice to `manifest.project_id` i `manifest.document_id` (nowe ID projektu);
   - po normalizacji tych dwóch pól dokumenty są identyczne;
   - zachowane są wszystkie 11 ID węzłów, 6 ID tokenów, `comp-saas-btn` i `asset_ref` wskazujący zasób `1ec0647e…05be`;
   - bajty zasobu są identyczne z wpisem `assets/<sha256>` w archiwum, a SHA-256 się zgadza.
7. Otwarcie zaimportowanego projektu, ekran Design z 11 warstwami, przeładowanie strony i ponowne otwarcie z tymi samymi 11 warstwami ([rs07-04-imported-design.png](./screenshots/rs07-04-imported-design.png)).

Manifest w dowodowym archiwum:

```json
{
  "archive_version": 1,
  "format_version": 1,
  "document": {
    "entry": "document.json",
    "sha256": "1b112583acae6ba045094028ac30834bbd26e7deca897e811bff69d8e4f55837",
    "byte_size": 10359,
    "format_version": 1,
    "document_id": "b55b9c02-39dd-462d-8d1c-b2bf0e2ab40f",
    "project_id": "d2adc1d5-daf2-4c79-884e-f66a0dfe595c",
    "title": "RS07 Roundtrip",
    "revision": 1
  },
  "tokens": {
    "count": 6,
    "sha256": "2b2018934131bae4453c5e1bdc2db8a38e97d62bdc5c453da3e98f5325e13282"
  },
  "dependencies": {
    "assets": ["1ec0647eef89c8d27c72390f32c2966fd504c06ede55de04af68247f42ea05be"],
    "components": ["comp-saas-btn"],
    "tokens": ["tok-accent-primary", "tok-radius-card", "tok-space-md", "tok-surface-canvas", "tok-surface-card", "tok-type-heading"],
    "sha256": "20fdf92df1dfe94bcbf6b5b8fc2ecb5f6aa528aade8661efbbfe2bacb0f998cd"
  },
  "assets": { "…": "wpis zasobu z sha256, mime_type, byte_size, dimensions, license, source" }
}
```

Pełny raport: [rs07-report.json](./rs07-report.json) (`ok: true`, 4/4 kroki `passed`, brak błędów konsoli, błędów strony, nieudanych żądań HTTP i żądań zewnętrznych).

## Testy automatyczne

```sh
pnpm --filter @layouthero/core exec vitest run src/assets.test.ts
# 44 passed

pnpm --filter web exec vitest run \
  src/storage/archiveImport.test.ts \
  src/routes/projectsArchive.test.tsx \
  src/routes/designArchive.test.tsx \
  src/routes/designAssets.test.tsx \
  src/kits/starterKits.test.ts
# 14 passed (w tym 2 testy RS10 w archiveImport.test.ts)

pnpm run typecheck
# wszystkie 15 pakietów bez błędów

pnpm --filter web run build
# OK (ostrzeżenie Vite o rozmiarze chunku > 500 kB)

node docs/production-plan/evidence/RS07/playwright.mjs
# ok: true, 4/4 kroki passed
```

Zakres testów:

- `packages/core/src/assets.test.ts`: kompletny manifest, zgodność skrótów dokumentu/tokenów/zależności, odrzucenie paczki bez `archive_version`, odrzucenie przyszłego `archive_version: 2`, wykrycie podmienionego dokumentu, round-trip kontenera i odrzucenie przyciętych bajtów.
- `apps/web/src/storage/archiveImport.test.ts`: eksport → usunięcie projektu → import z zachowaniem treści, referencji i SHA-256 zasobów po ponownym otwarciu repozytorium; odrzucenie paczki bez zasobu, bez manifestu, przyciętej oraz z brakującym zasobem wskazanym przez dokument — z 0 wpisów w `projects` i `trash`.
- `apps/web/src/routes/projectsArchive.test.tsx`: UI importu z archiwum, komunikat sukcesu, błąd `role="alert"` i brak projektu dla uszkodzonego pliku.
- `apps/web/src/routes/designArchive.test.tsx`: import `.lhproj` z ekranu Design tworzy trwały nowy projekt, przechodzi do niego, pokazuje komunikat i warstwy; projekt docelowy pozostaje pusty.

## Ograniczenia

- Import tworzy nowy projekt z nowymi `project_id`/`document_id`; wewnętrzne ID stron, węzłów, tokenów i komponentów oraz odwołania do zasobów są zachowane. Nie ma podmiany dokumentu w istniejącym projekcie.
- Kontener `.lhproj` pozostał w dotychczasowym formacie długości-prefiksowanym; zmienił się manifest i walidacja. Starsze paczki bez `archive_version` są odrzucane jako niekompletne, bez automatycznej migracji (migracje to RS08/RS09).
- Dwukrotny import tej samej paczki i rollback po błędzie po ostatnim zasobie są przedmiotem [dowodu RS10](../RS10/README.md); ten dowód obejmuje pojedynczy pełny round-trip i odrzucenie niekompletnej paczki.
- Nie aktualizowano wpisu w GitHub #2; wymagany komentarz do trackera: `RS07 DONE — eksport/import .lhproj, manifest v1, odrzucanie niekompletnych paczek; dowód docs/production-plan/evidence/RS07/README.md; następne RS08/RS09/RS10`.
