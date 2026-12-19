# RS02 — dziennik operacji, odtwarzanie i izolacja uszkodzonego ogona

Lokalny dowód realizacji RS02 na gałęzi `fix/recovery-ci` po `0adbbdc`: normalna ścieżka edytora/sesji/repozytorium zapisuje zatwierdzone partie jako wpisy dziennika z rewizją bazową, kolejnością i sumą kontrolną, a odtworzenie od migawki daje kanonicznie ten sam dokument. Uszkodzony ogon jest izolowany, a istniejący przepływ odzyskiwania zwraca ostatni spójny stan. Dowód nie zamyka M1-12 ani CI.

- **Gałąź:** `fix/recovery-ci`
- **Baza:** `0adbbdc`
- **Data:** 2026-12-18
- **Dane:** syntetyczne projekty lokalne; bez kont, kluczy, usług płatnych i bez push
- **Dokumentacja powiązana:** [RS01](../RS01/README.md), [RS03](../RS03/README.md), [RS04](../RS04/README.md)

## Zakres i format

- IndexedDB awansuje z wersji 3 do 4 i dodaje magazyn `journal` (klucz `journalKey`, jeden rekord na projekt, schemat 1). Starsze bazy i rekordy otwierają się bez migracji dokumentu; magazyn `journal` jest tworzony przy aktualizacji.
- Rekord dziennika zawiera kanoniczną migawkę bazową (`baseDocumentJson`, `baseDocumentRevision`, `baseStorageRevision`), ograniczoną listę wpisów i bieżącą `storageRevision`.
- Wpis dziennika: `order`, `baseRevision`, `resultRevision`, `storageRevision`, `operationsJson` (kanoniczny JSON), `idempotencyKey`, `updatedAt` i `checksum` — SHA-256 z kanonicznego JSON pól wpisu.
- Zapis dziennika odbywa się w tej samej transakcji IndexedDB co rekord projektu, punkt kontrolny, historia i nazwane punkty; przerwanie transakcji lub błąd limitu nie zostawia częściowego wpisu.
- Odtworzenie weryfikuje kolejność, ciąg rewizji, zakres `storageRevision`, unikalność kluczy idempotencji, sumę kontrolną, operacje przez `DocumentStore.applyBatch` z `expected_revision` i ścisłą walidację dokumentu. Czas `manifest.updated_at` jest ustawiany na zapisany `updatedAt` przed porównaniem kanonicznym.
- Pierwszy niepoprawny wpis i wszystko po nim jest traktowane jako uszkodzony ogon: poprawny prefiks pozostaje dostępny, a `LoadedProject.journal` raportuje `entryCount`, `discardedEntries` i `replayed`. `recover()` zwraca stan z dziennika (pełny lub prefiks), gdy rekord projektu jest uszkodzony; bez dziennika nadal działa dotychczasowe odzyskiwanie z punktów kontrolnych.
- Domyślny limit dziennika to 200 wpisów na projekt; przy przekroczeniu najstarsze wpisy są zwijane w nowszą migawkę bazową. Opcja repozytorium `maxJournalEntries` pozwala zmienić limit.
- Sesja śledzi partie oczekujące i epokę dziennika: równoległe zapisy i edycje w trakcie commita nie gubią ani nie dublują wpisów, a scalanie autosave nadal działa. Undo/redo/przywrócenie oraz zmiana dokumentu poza partią ustawiają granicę dziennika; partie po niej trafiają do następnego zapisu z nową migawką bazową.
- Bezpośredni commit repozytorium bez `journal` usuwa rekord dziennika; kolejny zapis sesji zakłada nową migawkę bazową. Publiczny format dokumentu i kopii odzyskiwania nie zmienił się.
- Nazwane punkty, historia cofania/ponawiania i istniejące limity pamięci działają bez zmian. Niezmienione pliki `docs/competitive/evidence/C1-04/parity.json` i `docs/production-plan/evidence/M1-04/parity.json` pozostały poza commitem.

## Weryfikacja

- `pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 64 testy PASS.
  - 100 rzeczywistych edycji przez sesję i repozytorium: 100 wpisów o kolejności 1–100, rekord odtworzony z migawki i dziennika jest kanonicznie równy zatwierdzonemu dokumentowi.
  - 100 edycji scalonych w jednym commicie: 100 wpisów z tą samą `storageRevision` i ciągłą rewizją bazową, odtworzenie kanonicznie równe.
  - Edycja w trakcie trwającego commita pozostaje w kolejnym zapisie; undo + nowa partia w jednym zapisie resetują granicę dziennika.
  - Uszkodzony ogon (zła suma kontrolna) daje poprawny prefiks, a `recover()` po uszkodzeniu projektu zwraca ostatni spójny stan; sam uszkodzony projekt bez dziennika nadal korzysta z punktów kontrolnych.
  - Przerwana transakcja, błąd limitu i niepoprawna partia nie zmieniają zapisanego dziennika; kompakcja ogranicza wpisy do skonfigurowanego limitu.
  - Baza w wersji 2 otwiera się po aktualizacji do wersji 4 z pustym `history` i `journal`, a pierwsza edycja zakłada dziennik.
  - Test edytora potwierdza wpis dziennika z prawdziwej partii UI i kanoniczne odtworzenie.
- `pnpm --filter @layouthero/core exec vitest run src/commands.test.ts` — 23 testy PASS.
- `pnpm run typecheck` — PASS.
- `pnpm --filter web run build` — PASS (ostrzeżenie Vite o chunku powyżej 500 kB).
- Chromium 140.0.7339.16: `node docs/production-plan/evidence/RS03/playwright.mjs`, `node docs/production-plan/evidence/RS04/playwright.mjs`, `node docs/production-plan/evidence/M1-12/playwright.mjs` — PASS. Skrypt RS03 sprawdza teraz bazę w wersji 4 i obecność magazynu `journal`; zaktualizowany raport RS03 jest w [restart-report.json](../RS03/restart-report.json).

## Ograniczenia

- To lokalny, ograniczony dowód RS02; nie uruchamiano pełnego CI ani pełnego zestawu wszystkich pakietów. M1-12 pozostaje otwarte.
- Dziennik przechowuje partie komend edytora; bezpośrednie zapisy repozytorium poza partią nie są odtwarzane z operacji i zaczynają nową migawkę bazową. Kompakcja/retencja RS05 nie jest deklarowana jako zamknięta.
- Wpis w live trackerze wymaga ręcznego dodania; zadanie nie publikowało zmian i nie wykonywało push.
