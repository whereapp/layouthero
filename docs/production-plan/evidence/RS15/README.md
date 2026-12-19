# RS15 — Aktualizacja cache

**Baza:** `510256c` (RS14; worktree `t3-11ff861d-07f8a239892d5505`, branch `t3/rs14-17-offline-cache-storage`).
**Wynik:** zestaw JS, WASM i zasobów jest wersjonowany jako całość (`layouthero-shell-<wersja>`, wersja z SHA-256 całego zestawu plików). Aktualizacja A → B przy dwóch otwartych kartach instaluje B w osobnym cache i czeka; zmiana następuje dopiero po zapisie niezapisanej pracy, a stare karty nadal dostają bajty A. Niepełna aktualizacja (C z błędem 404 na WASM) nie zastępuje działającej B i usuwa własny cache.

## Co zmieniono

- `apps/web/src/offline/updatePolicy.ts` (nowy w RS14, reguła poprawiona w RS15): `decideUpdateAction({ waitingVersion, currentVersion, dirty, requested, deferred })`:
  - `none` gdy brak nowszej wersji;
  - `offer` gdy wersja czeka i użytkownik jeszcze nie poprosił o włączenie (także przy niezapisanych zmianach);
  - `defer` gdy użytkownik poprosił o aktualizację (lub była już odłożona), a edytor ma niezapisane zmiany;
  - `activate` gdy żądanie/odłożenie jest aktywne i brak brudnych zmian.
- `apps/web/src/offline/registerOffline.ts` (RS14 + RS15): nasłuch `updatefound`/`statechange`, wersja oczekującego workera przez `MessageChannel` (`GET_VERSION`), `CLIENT_VERSION` dla każdej karty (także po `controllerchange`), `skipWaiting` tylko przez politykę, `RELEASE_VERSION` w workerze usuwa cache wersji, gdy żadna karta jej nie używa.
- `apps/web/src/components/OfflineBanner.tsx`: baner aktualizacji z przyciskiem `Zaktualizuj teraz`; przy odłożeniu pokazuje komunikat o oczekiwaniu na zapis; po aktywacji pokazuje komunikat „Nowa wersja jest aktywna. Odśwież kartę, aby jej użyć.” (bez automatycznego przeładowania, więc stara karta nie miesza wersji).
- `apps/web/src/routes/ProjectDesign.tsx`: `offlineRuntime.setDirty(dirty)` na podstawie `storageState.dirty`; zapis (autosave lub `Zapisz`/`Ponów zapis`) wyłącza dirty i pozwala aktywować odłożoną aktualizację.
- `apps/web/sw/sw-template.js` (RS14): instalacja pobiera pełny precache; przy pierwszym błędzie `caches.delete(CACHE_NAME)` i odrzucenie instalacji. `fetch` wybiera cache po wersji klienta (`CLIENT_VERSION`), a `/lh_adapter.wasm` po `?v=<wersja>`.
- `apps/web/vite.config.ts`: opcjonalny `LH_BUILD_TAG` dopisuje komentarz `LH_BUILD_TAG:<tag>` do plików JS po zbudowaniu (tylko build dowodowy, żeby A/B/C miały różne bajty i wersje mimo tych samych nazw plików).
- `apps/web/src/offline/offline.test.tsx`: 11 testów, w tym polityka aktualizacji i odłożenie do zapisu.
- `docs/production-plan/evidence/RS15/playwright.mjs` (nowy): buduje A, B, C z tego samego źródła (A bez taga, B z `LH_BUILD_TAG=B`, C z `LH_BUILD_TAG=C`), serwuje je naprzemiennie i steruje dwiema otwartymi kartami Chromium.

## Odbiór — A → B przy dwóch otwartych kartach bez mieszania wersji

Dowód z [rs15-report.json](./rs15-report.json) (Chromium 140.0.7339.16, Playwright 1.55.0, 2026-12-19). Wersje buildów: A `1c6a373db029`, B `938e4cf8b074`, C `82349bcb7cd3`.

1. `two-tabs-open-on-version-a` — dwie karty na `/projects`, obie `meta[name="lh-app-version"] = 1c6a373db029`; istnieje tylko cache `layouthero-shell-1c6a373db029`.
2. `version-b-waits-while-two-tabs-stay-on-a` — serwer przełącza się na build B, obie karty wywołują `registration.update()`: worker B instaluje się i czeka (`waitingVersion: 938e4cf8b074`), aktywny worker to nadal A. Obie karty pokazują baner „Dostępna nowa wersja aplikacji…”, ich `meta` pozostaje A, a pobranie pliku `/assets/index-*.js` w obu kartach nie zawiera znacznika `LH_BUILD_TAG:B`. Istnieją cache A i B (B osobny, nieaktywny).
3. `dirty-editor-defers-restart-until-save` — w karcie 2 utworzono projekt `RS15 Update` z `Frame 1`, wstrzyknięto `QuotaExceededError` w `IDBObjectStore.prototype.put` i dodano `Tekst 1` (rewizja 3 w pamięci, niezapisana). Kliknięcie `Zaktualizuj teraz` pokazuje „Nowa wersja poczeka na zapis zmian. Nie zamknięto niezapisanej pracy.”; worker B nadal czeka, aktywny jest A, pobrany JS w karcie 2 nadal nie zawiera `LH_BUILD_TAG:B` (brak mieszania wersji).
4. `update-activates-after-save-without-mixing` — usunięto błąd limitu i kliknięto `Ponów zapis` („Zapisano lokalnie”). Odłożona aktualizacja aktywuje workera B (`activeWorker: 938e4cf8b074`). Stare karty 1 i 2 nadal mają `meta` A i pobierają bajty A (`LH_BUILD_TAG:B: false`). Nowa karta 3 otwarta po aktywacji ma `meta` B i pobiera bajty B (`LH_BUILD_TAG:B: true`). Cache A pozostaje dla starych kart, cache B obsługuje nowe.
5. `incomplete-update-keeps-runnable-b` — serwer przełącza się na build C i zwraca 404 dla `/lh_adapter.wasm` (blokada odnotowana 2 razy). Instalacja C kończy się błędem: brak workera oczekującego, cache `layouthero-shell-82349bcb7cd3` nie istnieje, aktywny worker pozostaje B (`938e4cf8b074`), a nowa karta 4 otwiera aplikację z `meta` B.

## Próba negatywna — niepełna aktualizacja pozostawia uruchamialną A/B

- Krok `incomplete-update-keeps-runnable-b` opisany wyżej: niepełny precache nie tworzy trwałego cache C (`caches.delete` w `catch` instalacji), worker C nigdy nie dochodzi do `waiting`, a stara wersja B nadal się otwiera.
- Testy jednostkowe `RS15 versioned cache update policy`:
  - `defers a waiting version while dirty, then activates it only after the session is saved` — dirty + `requestUpdate()` daje `UPDATE_DEFERRED_MESSAGE`, brak `SKIP_WAITING`; `notifySessionSaved()` wysyła `SKIP_WAITING`, czyści `waitingVersion` i ustawia `UPDATE_READY_MESSAGE` z `lastActivationAt`;
  - `offers the update when clean and never activates without request or prior deferral`, `keeps offering without switching while dirty until the user asks for the update`, `does nothing when the waiting version equals the running version or is absent`.

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web exec vitest run src/offline/offline.test.tsx
# 1 file passed, 11 tests passed

timeout 500 node docs/production-plan/evidence/RS15/playwright.mjs
# ok: true, 5/5 kroków passed; brak błędów strony, konsoli i nieoczekiwanych odpowiedzi HTTP
# Skrypt sam buduje A, B, C (pnpm --filter web run build z LH_BUILD_TAG) i na końcu przywraca zwykły build w apps/web/dist.
```

## Ograniczenia i otwarte bramy

- Buildy A/B/C pochodzą z tego samego źródła; `LH_BUILD_TAG` dopisuje komentarz do JS po hashowaniu nazw przez Vite, żeby udowodnić izolację cache nawet przy identycznych nazwach plików. Nie zmieniono prawdziwego kodu funkcji między A i B; pełny test różnych funkcji aplikacji pozostaje **OPEN**.
- Sprawdzono Chromium 140 headless. Firefox i WebKit nie były uruchamiane tutaj (zakres RS17). Nagranie wideo nie było tworzone dla RS15; dowód to raport kroków i stanów cache.
- Aktywacja następuje po zapisie (`Zapisano lokalnie`), ale stara karta nie przeładowuje się automatycznie — pokazuje komunikat „Odśwież kartę, aby jej użyć”. Zachowanie przy trwale otwartych starych kartach (retencja starych cache przez `RELEASE_VERSION`) nie było testowane w długim scenariuszu zamykania kart; **OPEN** dla testu zwalniania cache.
- Nie aktualizowano wpisu w GitHub #2.
