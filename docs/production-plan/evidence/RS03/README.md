# RS03 — cofanie po restarcie

Lokalny dowód realizacji RS03 / M1-10: trwały stos cofania i ponawiania jest zapisywany razem z dokumentem i kursorem historii w IndexedDB, a po rzeczywistym restarcie procesu Chromium zwykły edytor nadal wykonuje cofanie i ponawianie jako nowe rewizje. Dowód nie zamyka szerszego etapu M1-12 ani wymagań RS02/RS04.

- **Gałąź:** `fix/recovery-ci`
- **SHA:** `fa9dd38` (implementacja RS03) i `3db65e4` (synchronizacja przycisków cofania i ponawiania z ograniczoną historią) na gałęzi `fix/recovery-ci`; baza `0d03c32`
- **Data:** 2026-12-18
- **Środowisko:** Linux 7.0.0-48-generic x86_64; Node v22.23.5; pnpm 9.15.0; Python 3.14.4; Playwright 1.55.0; Chromium 140.0.7339.16
- **Dane:** syntetyczne lokalne projekty bez konta, kluczy i usług płatnych
- **Artefakt:** [restart-report.json](restart-report.json)
- **Skrypt:** [playwright.mjs](playwright.mjs)

## Zakres i format

- `DocumentStore` eksportuje ograniczony kursor historii (`past`/`future` z migawkami dokumentów, `target_revision`, `changed_ids` i opcjonalnym `idempotency_key`) i przyjmuje go przy otwarciu. Limit domyślny: 50 pozycji na stos.
- IndexedDB awansuje z wersji 2 do 4: magazyn `history` z rekordami w wersji schematu 1 pochodzi z RS03, a addytywny magazyn `journal` dodaje RS02. Rekord historii jest zapisywany lub czyszczony w tej samej transakcji co rekord projektu i punkt kontrolny; usunięcie projektu usuwa też historię.
- Odczyt weryfikuje zgodność `historyKey`/`projectId`, `storageRevision`, wersji schematu i ścisłą walidację dokumentów migawek. Brak rekordu, niezgodny kurs, uszkodzone dane lub nowsza wersja schematu są bezpiecznie ignorowane, a dokument nadal się otwiera.
- Brak zmian publicznego formatu dokumentu i kopii odzyskiwania. Dziennik nazwanych punktów pozostaje historią sesyjną i jest osobny od trwałego stosu cofania (RS04 poza zakresem).
- Stary projekt bez historii otwiera się z jawną granicą cofania: `Historia sprzed ponownego otwarcia jest niedostępna. Zostaje bieżąca rewizja.`

## E2E: rzeczywisty restart Chromium

Skrypt buduje serwer statyczny z `apps/web/dist`, uruchamia Chromium z trwałym profilem użytkownika (`launchPersistentContext`) i przechodzi zwykłą trasę `/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId`.

1. **A → B:** utworzenie ramki `Frame 1` zapisuje rewizję dokumentu 2 i rekord historii o `storageRevision: 2` (`past: 1`, `future: 0`).
2. **Restart procesu:** zamknięcie całego kontekstu trwałego kończy pierwszy proces Chromium; ponowne uruchomienie używa tego samego profilu.
3. **Otwarcie B:** ta sama trasa edytora pokazuje `Revision 2`, `Frame 1`, aktywny przycisk `Cofnij`, wyłączony `Ponów` i brak komunikatu granicy starego pliku.
4. **Cofnięcie do A:** `Cofnij` publikuje rewizję 3, usuwa ramkę i zapisuje `history.future: [{ targetRevision: 2, documentRevision: 2 }]` przy `storageRevision: 3`.
5. **Ponowienie B:** `Ponów` publikuje rewizję 4, przywraca `Frame 1` i zapisuje `history.past: [{ targetRevision: 3, documentRevision: 3 }]` przy `storageRevision: 4`.
6. **Drugi restart:** po ponownym zamknięciu i uruchomieniu procesu widok pokazuje `Revision 4`, `Frame 1` i nadal aktywny przycisk `Cofnij`.

Wynik: wszystkie kroki PASS, bez błędów strony, konsoli i nieudanych żądań HTTP. Rzeczywisty `storageRevision`, `documentRevision` i zawartość stosu historii są zgodne w IndexedDB na każdym kroku.

## E2E: stary plik bez historii

Osobny profil zawiera projekt zapisany najpierw jako rewizja 2, następnie ten sam rekord projektu jest umieszczany w rzeczywistej bazie IndexedDB w wersji 2 bez magazynu `history` (magazyny `projects`, `checkpoints`, `assets`). Po restarcie Chromium:

- aplikacja aktualizuje bazę z wersji 2 do 4 i tworzy magazyny `history` oraz `journal`,
- dokument otwiera się bez utraty danych (`Revision 2`, `Frame 1`),
- `Cofnij` i `Ponów` są wyłączone,
- dialog `Historia` pokazuje jawny komunikat granicy cofania,
- rekord historii pozostaje pusty (`history: null`).

Wynik: PASS, bez błędów strony, konsoli i nieudanych żądań HTTP.

## Testy i checki

- `pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 64 testy PASS (w tym testy RS03 trwałego kursora, atomowości transakcji, limitu, uszkodzonych/niezgodnych rekordów, migracji bazy v2 bez historii, ponownego otwarcia edytora, granicy starego pliku i wyłączania cofania po wyczerpaniu ograniczonego stosu oraz testy RS02 dziennika i izolacji uszkodzonego ogona).
- `pnpm --filter @layouthero/core exec vitest run src/commands.test.ts` — 23 testy PASS (w tym eksport/ograniczenie/hydracja historii i odrzucanie uszkodzonych wpisów).
- `pnpm run typecheck` — PASS.
- `pnpm run build` — PASS (ostrzeżenie Vite o chunku powyżej 500 kB).
- `node docs/production-plan/evidence/RS03/playwright.mjs` — PASS w Chromium 140.0.7339.16; raport w [restart-report.json](restart-report.json).
- `python3 docs/production-plan/check_v4.py` — PASS (140 zadań, 20 opcji, 54 pakiety).

## Powtórzenie

Z korzenia repozytorium, z Node 22 i pnpm 9:

```sh
pnpm install --frozen-lockfile
pnpm --filter web run build
node docs/production-plan/evidence/RS03/playwright.mjs
pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx
pnpm --filter @layouthero/core exec vitest run src/commands.test.ts
```

Skrypt używa Chromium zainstalowanego przez Playwright. Inny plik można wskazać przez `CHROMIUM_PATH`.

## Ograniczenia i otwarte punkty

- To lokalny dowód RS03; nie uruchamiano pełnego zestawu testów wszystkich pakietów ani CI. Szerszy etap M1-12 pozostaje otwarty (bramka K11/akceptacja opiekuna oraz CI); ten raport go nie zamyka.
- Nazwane punkty historii i rozgałęzienie po nowej edycji to osobne wymaganie RS04; nie są trwałe w tym zakresie. Operacyjny dziennik RS02 i kompakcja RS05 nie są deklarowane jako zamknięte.
- Wpis w live trackerze #2 wymaga ręcznego dodania; zadanie obejmowało wyłącznie lokalny commit i nie publikowało zmian.
