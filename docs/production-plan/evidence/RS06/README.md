# RS06 — stara karta, porównanie z wersją aktywną i własna kopia

Lokalny dowód realizacji RS06 / M1-06 na gałęzi `fix/recovery-ci` po `9d589ac`: dwie karty otwierają ten sam projekt na tej samej rewizji bazowej, pierwsza karta zapisuje trwałą edycję, a druga karta nie może jej nadpisać nawet bez powiadomienia (ścieżka jak po uśpieniu). Konflikt pokazuje widoczne różnice względem aktywnej wersji w magazynie, a przegrana karta może pobrać własną kopię odzyskiwania. Dowód nie zamyka szerszego etapu M1-12 ani CI.

- **Gałąź:** `fix/recovery-ci`
- **Baza:** `9d589ac`
- **Data:** 2026-12-18
- **Środowisko:** Linux 7.0.0-48-generic x86_64; Node v22.23.5; pnpm 9.15.0; Python 3.14.4; Playwright 1.55.0; Chromium 140.0.7339.16
- **Dane:** syntetyczne lokalne projekty bez konta, kluczy i usług płatnych
- **Artefakt:** [rs06-report.json](rs06-report.json)
- **Pobrana kopia z E2E:** [rs06-recovery-export.json](rs06-recovery-export.json)
- **Skrypt:** [playwright.mjs](playwright.mjs)

## Zakres i format

- Zapis nadal używa CAS w IndexedDB: `expectedRevision` i `writerTabId` decydują o `TAB_CONFLICT` / `REVISION_CONFLICT`. Nie zmieniono wersji bazy ani schematu rekordu projektu, historii, nazwanych punktów ani dziennika.
- Po każdym nieudanym zapisie konfliktowym (oraz po powiadomieniu o commicie innej karty) sesja odczytuje bieżącą trwałą wersję i buduje tylko do odczytu `ConflictComparison`: rewizję zapisu i rewizję dokumentu po obu stronach, liczbę węzłów, różnicę tytułu oraz listy węzłów tylko lokalnych, tylko trwałych i zmienionych w obu. Porównanie nie modyfikuje dokumentu lokalnego ani zapisanego.
- Edytor pokazuje w regionie `Porównanie z wersją aktywną` różnice względem trwałej wersji (np. `Tylko w aktywnej wersji: Frame 1`, `Tylko w Twojej kopii: Tekst 1`) i nadal oferuje `Pobierz kopię odzyskiwania`, gdy lokalne zmiany są niezapisane.
- Nieudany zapis nie zmienia projektu, punktów kontrolnych, historii, nazwanych punktów ani dziennika. Ponowna próba zapisu starej karty nadal kończy się `TAB_CONFLICT`; brak powiadomienia między kartami nie osłabia CAS.
- `exportRecovery()` zwraca kopię `layouthero-recovery` v1 z lokalną migawką `unsaved` (własne niezapisane zmiany) oraz `committedFallback` z bieżącej trwałej wersji; kopia nie nadpisuje projektu.

## E2E: dwie karty w Chromium na zwykłej trasie edytora

Skrypt buduje serwer statyczny z `apps/web/dist` i przechodzi zwykłą trasę `/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId`.

1. **Ta sama baza:** karta A tworzy projekt i otwiera edytor na rewizji 1; karta B otwiera ten sam adres edytora na rewizji 1. W karcie B wyłączono `BroadcastChannel` (`undefined`), aby zasymulować kartę w tle/uśpieniu, która nie dostaje powiadomień.
2. **Wygrywająca trwała edycja:** karta A tworzy `Frame 1`; autosave zapisuje `storageRevision: 2`, `documentRevision: 2`, historię `past: 1` i wpis dziennika. Karta A nazywa punkt `Winner` (rewizja 2), co zapisuje `storageRevision: 3` bez utraty dokumentu, historii ani wpisu dziennika.
3. **Stara karta bez powiadomienia:** karta B nadal pokazuje rewizję 1 i pustą stronę. Tworzy lokalnie `Tekst 1` (rewizja dokumentu 2) i klika `Zapisz`.
4. **Brak nadpisania i widoczne różnice:** zapis kończy się `Konflikt kart: inna karta zapisała ten projekt. Lokalne zmiany są nadal otwarte.` Region porównania pokazuje `Aktywna wersja: rewizja zapisu 3, rewizja dokumentu 2`, `Twoja kopia: baza 1, rewizja dokumentu 2`, `Tylko w aktywnej wersji: Frame 1` oraz `Tylko w Twojej kopii: Tekst 1`. Lokalny `Tekst 1` zostaje w drzewie warstw.
5. **Trwały stan bez zmian:** surowy odcisk rekordu projektu, historii, dziennika i punktów kontrolnych przed i po nieudanym zapisie jest identyczny; `storageRevision: 3`, `documentRevision: 2`, `Frame 1`, nazwany punkt `Winner` i wpis dziennika pozostają nietknięte.
6. **Własna kopia:** przycisk `Pobierz kopię odzyskiwania` pobiera plik `layouthero-recovery-<projectId>.json` (zapisany jako [rs06-recovery-export.json](rs06-recovery-export.json)). Kopia ma `baseRevision: 1`, `activeSnapshot.source: "unsaved"` z `Tekst 1` (rewizja dokumentu 2) oraz `committedFallback` z trwałego `Frame 1` (`storageRevision: 3`, rewizja dokumentu 2).
7. **Ponowna próba i odświeżenie:** ponowne `Zapisz` w starej karcie nadal pokazuje konflikt i nie zmienia trwałego odcisku. Po odświeżeniu karta B otwiera trwałą wersję z `Frame 1` (rewizja 2), a w dialogu `Historia` nadal jest punkt `Winner — rewizja 2`. Karta A nadal pokazuje `Frame 1`.

Wynik: wszystkie kroki PASS, bez błędów strony, konsoli i nieudanych żądań HTTP; baza pozostaje w wersji 4 z magazynami `projects`, `checkpoints`, `assets`, `history`, `journal`.

## Testy i checki

- `pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 67 testów PASS. Nowe testy RS06: czyste porównanie węzłów bez mutacji dokumentów; sesja starej karty bez `BroadcastChannel` dostaje `TAB_CONFLICT`, zachowuje lokalny `Tekst 1`, raportuje różnice względem `Frame 1`, nie zmienia surowych rekordów projektu/historii/dziennika/punktów kontrolnych przy pierwszej i ponowionej próbie oraz eksportuje własną kopię z trwałym fallbackiem; test edytora pokazuje region `Porównanie z wersją aktywną` z `Frame 1` vs `Tekst 1` i przycisk `Pobierz kopię odzyskiwania`.
- `pnpm --filter @layouthero/core exec vitest run src/commands.test.ts` — 23 testy PASS.
- `pnpm run typecheck` — PASS.
- `pnpm --filter web run build` — PASS (ostrzeżenie Vite o chunku powyżej 500 kB).
- `node docs/production-plan/evidence/RS06/playwright.mjs` — PASS w Chromium 140.0.7339.16; raport w [rs06-report.json](rs06-report.json), pobrana kopia w [rs06-recovery-export.json](rs06-recovery-export.json).
- Regresja Chromium: `node docs/production-plan/evidence/RS03/playwright.mjs`, `node docs/production-plan/evidence/RS04/playwright.mjs`, `node docs/production-plan/evidence/M1-12/playwright.mjs` — PASS. Wygenerowane ponownie pliki dowodów M1-12/RS03/RS04 nie zostały dołączone do commita RS06.
- `python3 docs/production-plan/check_v4.py` — PASS (140 zadań, 20 opcji, 54 pakiety).

## Powtórzenie

```sh
pnpm install --frozen-lockfile
pnpm --filter web run build
node docs/production-plan/evidence/RS06/playwright.mjs
pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx
pnpm --filter @layouthero/core exec vitest run src/commands.test.ts
```

Skrypt używa Chromium zainstalowanego przez Playwright; inny plik można wskazać przez `CHROMIUM_PATH`.

## Ograniczenia i otwarte punkty

- Ścieżkę „brak powiadomienia po uśpieniu” zasymulowano przez wyłączenie `BroadcastChannel` w drugiej karcie w prawdziwym Chromium; nie zamrażano procesu karty ani systemu operacyjnego. Autorytatywny CAS w IndexedDB jest dodatkowo sprawdzony w teście sesji bez kanału powiadomień.
- Porównanie pokazuje różnice metadanych i węzłów pogrupowane po ID (nazwa, typ, strona); nie jest to pełny diff właściwości geometrycznych ani tekstu.
- Brak automatycznego scalania lub podmiany dokumentu lokalnego po konflikcie: użytkownik zachowuje własną kopię, może ją pobrać i odświeżyć projekt do trwałej wersji.
- To lokalny dowód RS06; nie uruchamiano pełnego zestawu testów wszystkich pakietów ani CI. Szerszy etap M1-12 pozostaje otwarty (bramka K11/akceptacja opiekuna oraz CI).
- Istniejące niezacommitowane pliki `docs/competitive/evidence/C1-04/parity.json` i `docs/production-plan/evidence/M1-04/parity.json` pozostały nietknięte i poza commitem.
