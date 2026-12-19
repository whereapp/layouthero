# RS12 — brak miejsca i ponowienie zapisu

Lokalny dowód realizacji RS12 / M1-06 na gałęzi `fix/recovery-ci` po `0fdc941`: zwykły edytor pokazuje dostępne oszacowanie magazynu, ostatnią trwałą rewizję, kopię odzyskiwania i jawne ponowienie zapisu. Wstrzyknięty w Chromium `QuotaExceededError` zatrzymuje zapis bez utraty zmian w pamięci, a po zwolnieniu warunku `Ponów zapis` zapisuje tę samą edycję bez jej powtarzania. Dowód nie zamyka szerszego etapu M1-12 ani CI.

- **Gałąź:** `fix/recovery-ci`
- **Baza:** `0fdc941`
- **Data:** 2026-12-18
- **Środowisko:** Linux 7.0.0-48-generic x86_64; Node v22.23.5; pnpm 9.15.0; Python 3.14.4; Playwright 1.55.0; Chromium 140.0.7339.16
- **Dane:** syntetyczny lokalny projekt bez konta, kluczy i usług płatnych
- **Artefakt:** [rs12-report.json](rs12-report.json)
- **Pobrana kopia z E2E:** [rs12-recovery-export.json](rs12-recovery-export.json)
- **Skrypt:** [playwright.mjs](playwright.mjs)

## Zakres i format

- Ponownie użyto istniejącej sesji `ProjectStorageSession`, wykrywania `QUOTA_EXCEEDED` w `IndexedDbCheckpointRepository` (m.in. `QuotaExceededError`, kod 22/1014), `exportRecovery()` oraz formatu kopii `layouthero-recovery` v1. Nie zmieniono schematu IndexedDB ani semantyki błędów/konfliktów.
- Drobny moduł `storageEstimate.ts` odczytuje `navigator.storage.estimate()` i pokazuje `usage`/`quota` z procentem (dla niezerowego zużycia poniżej 1%: `<1%`). Brak API, odrzucenie obietnicy lub brak sensownych liczb daje czysty komunikat `Szacowane użycie magazynu jest niedostępne w tej przeglądarce.`; częściowe dane pokazują odpowiednio użycie albo limit jako nieznany.
- Pasek zapisu na zwykłej trasie edytora pokazuje `Ostatnia trwała rewizja: <n>` (albo `brak`), oszacowanie magazynu, przy błędzie `QUOTA_EXCEEDED` jawny alert o braku miejsca i przycisk `Ponów zapis`. Dotychczasowy `Zapisz`, porównanie konfliktu i przycisk `Pobierz kopię odzyskiwania` zachowują dotychczasowe zachowanie.
- `downloadRecovery` łapie błędy eksportu/pobrania i zawsze sprząta URL obiektowy w `finally`; nieudane pobranie pokazuje alert `Nie udało się pobrać kopii odzyskiwania. Niezapisane zmiany pozostają w edytorze.` i nie resetuje sesji ani niezapisanych zmian.

## E2E: quota, kopia i ponowienie w Chromium

Skrypt buduje serwer statyczny z `apps/web/dist`, uruchamia Chromium z trwałym profilem (`launchPersistentContext`) i przechodzi zwykłą trasę `/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId`.

1. **Baza:** `Frame 1` zapisuje się przez autosave jako `storageRevision: 2`, `documentRevision: 2`, historia `past: 1` i jeden wpis dziennika. Pasek pokazuje `Ostatnia trwała rewizja: 2` oraz oszacowanie z działającego `navigator.storage.estimate()` (użycie i limit; w Chromium np. `Szacowane użycie magazynu: 16,9 KB z 6,86 GB (<1%).`).
2. **Wstrzyknięcie limitu:** przed utworzeniem `Tekst 1` włączono warunek, w którym `IDBObjectStore.prototype.put` rzuca `DOMException(..., "QuotaExceededError")`; aplikacja klasyfikuje go przez prawdziwą ścieżkę repozytorium jako `QUOTA_EXCEEDED`. Po edycji (`Revision 3`) i kliknięciu `Zapisz` pojawia się alert `Brak miejsca w magazynie lokalnym. Zmiany nadal są w edytorze i nie zostały zapisane. Pobierz kopię odzyskiwania lub zwolnij miejsce i ponów zapis.`, a także `Ponów zapis`.
3. **Pamięć bez zmian trwałych:** podczas aktywnego limitu nazwano punkt `Punkt RS12` (rewizja 3). Lokalne `Frame 1` i `Tekst 1`, historia oraz nazwany punkt pozostają w pamięci; `Ostatnia trwała rewizja: 2` się nie zmienia, a surowy odcisk projektu, punktów kontrolnych, historii i dziennika jest identyczny jak w bazie.
4. **Anulowane pobranie:** pobranie lokalnego Bloba kończy się w Chromium zbyt szybko, aby zdążyć z `Download.cancel()`, dlatego anulowanie zasymulowano deterministycznie przez przechwycenie natywnego `click` kotwicy pobierania przed startem pobrania (klik wraca normalnie, nie ma zdarzenia download). Nie ma błędu kopii, a `Tekst 1`, punkt i alert quota pozostają; trwały stan bez zmian.
5. **Nieudane pobranie:** podmieniono `URL.createObjectURL` na rzucające `NotAllowedError`. Pojawia się alert `Nie udało się pobrać kopii odzyskiwania. Niezapisane zmiany pozostają w edytorze.`; oba węzły, rewizja 3 i trwały stan pozostają nietknięte.
6. **Skuteczna kopia:** pobrany [rs12-recovery-export.json](rs12-recovery-export.json) to `layouthero-recovery` v1 z `baseRevision: 2`, migawką `unsaved` (rewizja dokumentu 3, `Frame 1` i `Tekst 1`) oraz `committedFallback` (rewizja zapisu 2, rewizja dokumentu 2, `Frame 1`). Pobranie nie zmienia trwałego stanu.
7. **Ponowienie bez powtarzania edycji:** po wyłączeniu warunku limitu kliknięto wyłącznie `Ponów zapis`. Zapisuje się ta sama rewizja dokumentu 3 i `storageRevision: 3` z `Frame 1` i `Tekst 1`, historią `past: 2`, nazwanym punktem `Punkt RS12` (rewizja 3, oba węzły) i dziennikiem z wpisami `orders: [1, 2]` oraz poprawnymi 64-znakowymi checksumami. UI pokazuje `Revision 3`, `Zapisano lokalnie` i `Ostatnia trwała rewizja: 3`; nie ma duplikatu węzła ani nowej rewizji.
8. **Ponowne otwarcie po restarcie:** kontekst trwały zamyka pierwszy proces Chromium; po ponownym uruchomieniu na tym samym profilu ta sama trasa pokazuje rewizję 3, `Frame 1`, `Tekst 1`, `Zapisano lokalnie`, `Ostatnia trwała rewizja: 3` i punkt `Punkt RS12 — rewizja 3`. Surowy odcisk projektu/historii/dziennika i checksumy są identyczne jak po ponowieniu.

Wynik: wszystkie kroki PASS, bez błędów strony, konsoli i nieudanych żądań HTTP; baza pozostaje w wersji 4.

## Testy i checki

- `pnpm --filter web exec vitest run src/storage/storageEstimate.test.ts src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 77 testów PASS (3 nowe testy oszacowania, 50 storage, 21 edytora, 3 zasobów). Nowe testy RS12: trwały warunek `maxBytes` w sesji zachowuje niezapisany dokument, historię, nazwane punkty i dziennik, eksportuje kopię z migawką `unsaved` i fallbackiem, po zwolnieniu limitu ponawia ten sam zapis oraz weryfikuje reopen; test trasy pokazuje oszacowanie, alert quota i `Ponów zapis`, zachowuje zmiany po nieudanym i anulowanym pobraniu oraz czyści błąd po udanym eksporcie; test braku API pokazuje czysty komunikat. Testy konfliktu RS06 nadal przechodzą.
- `pnpm --filter @layouthero/core exec vitest run src/commands.test.ts` — 23 testy PASS.
- `pnpm run typecheck` — PASS.
- `pnpm --filter web run build` — PASS (ostrzeżenie Vite o chunku powyżej 500 kB).
- `node docs/production-plan/evidence/RS12/playwright.mjs` — PASS w Chromium 140.0.7339.16 (9 kroków); raport w [rs12-report.json](rs12-report.json), pobrana kopia w [rs12-recovery-export.json](rs12-recovery-export.json).
- Regresja Chromium: `node docs/production-plan/evidence/RS06/playwright.mjs` PASS, `node docs/production-plan/evidence/M1-12/playwright.mjs` PASS. Wygenerowane ponownie pliki dowodów RS06/M1-12 nie zostały dołączone do commita RS12.
- `python3 docs/production-plan/check_v4.py` — PASS (140 zadań, 20 opcji, 54 pakiety, 65 referencji ekranów; 180 kart wykonania, 145 bezpośrednich zależności).

## Powtórzenie

```sh
pnpm install --frozen-lockfile
pnpm --filter web run build
node docs/production-plan/evidence/RS12/playwright.mjs
pnpm --filter web exec vitest run src/storage/storageEstimate.test.ts src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx
```

Skrypt używa Chromium zainstalowanego przez Playwright; inny plik można wskazać przez `CHROMIUM_PATH`.

## Ograniczenia i otwarte punkty

- To lokalny dowód RS12; nie uruchomiano pełnego zestawu testów wszystkich pakietów ani CI. Szerszy etap M1-12 pozostaje otwarty (bramka K11/akceptacja opiekuna oraz CI).
- Limit miejsca wstrzyknięto deterministycznie w Chromium przez warunkowe rzucenie `QuotaExceededError` z `IDBObjectStore.prototype.put`, zamiast zapełniać rzeczywisty dysk; użyta jest prawdziwa ścieżka klasyfikacji błędu i transakcji IndexedDB.
- Anulowanie pobrania zasymulowano przez zatrzymanie natywnego kliknięcia kotwicy przed startem pobrania (lokalny Blob kończy się natychmiast, więc `Download.cancel()` nie zdąży anulować). Rzeczywisty błąd ścieżki pobierania sprawdzono osobno przez rzucenie z `URL.createObjectURL`; oba scenariusze zostawiają zmiany w pamięci.
- `navigator.storage.estimate()` jest przybliżeniem przeglądarki, nie dokładnym pomiarem zajętości dysku; UI odświeża je przy zmianie trwałej rewizji i bezpiecznie pokazuje brak danych, gdy API jest niedostępne.
- Istniejące niezacommitowane pliki `docs/competitive/evidence/C1-04/parity.json` i `docs/production-plan/evidence/M1-04/parity.json` pozostały nietknięte i poza commitem.
