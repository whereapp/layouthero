# RS14 — Pełna sesja offline

**Baza kodu:** `510256c`. Ponowna weryfikacja 2026-12-19 na gałęzi `t3/finish-rs17-verify-rs14-16` (kod RS14 plus zmiany RS17), Chromium 140.0.7339.16, Playwright 1.55.0.
**Wynik:** po pierwszym poprawnym uruchomieniu online service worker zapisuje całą powłokę (HTML, JS, CSS, WASM) w wersjonowanym cache; po restarcie Chromium bez sieci projekt da się otworzyć, utworzyć, edytować i wyeksportować `.lhproj`. Pierwsze uruchomienie bez cache lub bez obsługi service workera pokazuje jawne wymagania offline zamiast pustego ekranu.

## Co zmieniono

- `apps/web/sw/sw-template.js` (nowy): service worker generowany przy buildzie. Cache `layouthero-shell-<wersja>`. `install` pobiera cały zestaw precache (`/index.html`, `/assets/*.js`, `/assets/*.css`, `/lh_adapter.wasm`) z `cache: "reload"`; każdy błąd pobrania usuwa nowy cache i przerywa instalację (podstawa RS15). `fetch` obsługuje nawigację z cache `/index.html`, stałe ścieżki (`/lh_adapter.wasm`, `/favicon.svg`) z `?v=<wersja>` oraz `/assets/*` z cache. Brak cache przy nawigacji zwraca stronę z wyjaśnieniem wymagań zamiast pustej odpowiedzi.
- `apps/web/vite.config.ts`: plugin `layouthero-offline-service-worker` w `writeBundle` liczy SHA-256 całego zestawu plików `dist`, wpisuje `meta[name="lh-app-version"]` do `index.html` i emituje `dist/sw.js` z wersją oraz listą precache.
- `apps/web/index.html`: domyślne `meta[name="lh-app-version"]` i inline fallback `#lh-boot-fallback` pokazywany po 4 s, gdy aplikacja nie wystartowała (wyjaśnia wymagania zamiast pustego `#root`).
- `apps/web/src/offline/offlineSupport.ts` (nowy): `detectOfflineSupport` sprawdza `navigator.serviceWorker`, `caches` i `indexedDB`; zwraca komunikat wymagań.
- `apps/web/src/offline/version.ts` (nowy): odczyt wersji z meta i `versionedAssetUrl`.
- `apps/web/src/offline/registerOffline.ts` (nowy): rejestracja `/sw.js`, wysyłanie `CLIENT_VERSION`, nasłuch `updatefound`, stan aktualizacji (szczegóły w RS15).
- `apps/web/src/components/OfflineBanner.tsx` (nowy): pokazuje wymagania offline, gdy rejestracja jest niemożliwa lub nieudana.
- `apps/web/src/canvas/wasmArtifact.ts`: `loadCanvasRenderer` pobiera `/lh_adapter.wasm?v=<wersja>` (w dev query jest ignorowany przez middleware Vite).
- `apps/web/src/main.tsx`, `apps/web/src/App.tsx`: start runtime offline i render `OfflineBanner`.
- `apps/web/src/offline/offline.test.tsx` (nowy): testy jednostkowe wymagań offline, wersjonowania WASM, polityki aktualizacji (RS15) i komunikatu na pierwszym uruchomieniu bez cache.
- `docs/production-plan/evidence/RS14/playwright.mjs` (nowy): skrypt dowodu Chromium.

## Odbiór — odłącz sieć, uruchom ponownie, utwórz, edytuj i wyeksportuj projekt

Dowód z [rs14-report.json](./rs14-report.json) (Chromium 140.0.7339.16, Playwright 1.55.0, ponowny bieg 2026-12-19, `ok: true`, 4/4):

```json
{
  "version": "10cb405f1ca8",
  "cacheName": "layouthero-shell-10cb405f1ca8",
  "cachedFiles": [
    "/__lh_offline_meta__",
    "/assets/index-8a7z8P0h.css",
    "/assets/index-DAi2LOmH.js",
    "/index.html",
    "/lh_adapter.wasm"
  ]
}
```

Kroki w [playwright.mjs](./playwright.mjs):

1. `first-online-run-precache` — pierwsze uruchomienie online, rejestracja `/sw.js`, cache `layouthero-shell-10cb405f1ca8` z `/index.html`, CSS, JS i `/lh_adapter.wasm`.
2. `offline-restart-create-and-edit` — zamknięcie Chromium i ponowne uruchomienie tego samego profilu z `context.setOffline(true)`. Projekt `RS14 Offline` (`b02c16d5-a2b6-4e97-81ac-0883c9c70dbc`), ramka `Frame 1`, `storageRevision: 2`, `documentRevision: 2`, `bodyLength: 853`. Cztery żądania offline z service workera; WASM jako `/lh_adapter.wasm?v=10cb405f1ca8`.
3. `offline-export-lhproj` — przy odłączonej sieci `Export .lhproj` pobrał `RS14_Offline.lhproj` (1702 B): `manifest.json` i `document.json`, `archiveVersion: 1`, tytuł `RS14 Offline`, rewizja dokumentu 2, węzeł `Frame 1`. Artefakt: [rs14-offline-export.lhproj](./rs14-offline-export.lhproj). Zrzut: [rs14-offline-export.png](./rs14-offline-export.png).
4. Nagrania wideo: [rs14-online-precache.webm](./rs14-online-precache.webm), [rs14-offline-session.webm](./rs14-offline-session.webm). Pełny rejestr żądań online i offline jest w `rs14-report.json` (`requests.onlineFirstRun`, `requests.offlineRestart`).

## Próba negatywna — pierwsze uruchomienie bez cache wyjaśnia wymagania

- Test jednostkowy `RS14 offline support requirements` → `shows an explicit requirement message instead of an empty shell on first launch without a cache`: brak `serviceWorker`/`caches`/`indexedDB` ustawia stan `unsupported` i renderuje `data-testid="offline-requirements"` z tekstem: „Tryb offline wymaga pierwszego uruchomienia online w przeglądarce z service worker, Cache Storage i IndexedDB. Po pierwszym poprawnym uruchomieniu powłoka, WASM, fonty systemowe i pliki lokalne zostają w pamięci cache.”
- Krok Chromium `first-launch-without-cache-explains-requirements` — czysty profil z `navigator.serviceWorker = undefined`: strona `/projects` renderuje się, a baner `offline-requirements` pokazuje ten sam tekst wymagań zamiast pustego ekranu (`requirementsText` w raporcie).
- Inline fallback w `index.html` pokazuje komunikat po 4 s, jeżeli moduł główny nie wystartował (np. brak pliku JS przy pierwszym uruchomieniu offline, gdy `index.html` jest jeszcze dostępny).

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web exec vitest run src/offline/offline.test.tsx src/components/viewFailure.test.tsx
# 2 files passed, 18 tests passed (offline.test.tsx: 11, viewFailure.test.tsx: 7)

timeout 900 node docs/production-plan/evidence/RS14/playwright.mjs
# exit 0 (19.1 s); ok: true, 4/4 kroki passed
# cache layouthero-shell-10cb405f1ca8; eksport 1702 B; error: null
```

## Ograniczenia i otwarte bramy

- Pierwsze uruchomienie całkowicie offline bez wcześniejszej wizyty online nie może zostać obsłużone przez service worker (przeglądarka nie ma jeszcze żadnego skryptu SW ani `index.html`); przeglądarka pokazuje wtedy własny błąd sieci. Zaimplementowany komunikat wymagań obejmuje przypadek braku obsługi SW/Cache/IndexedDB oraz fallback, gdy `index.html` się załaduje, a moduł aplikacji nie. Zimny start offline z zerowym cache pozostaje **OPEN** (ograniczenie platformy web).
- Aplikacja nie używa plików webfont (CSS korzysta z fontów systemowych), więc precache obejmuje HTML, JS, CSS i WASM, a nie pliki fontów. **OPEN** dla przyszłych fontów webfont.
- Nagrania wideo powstały w headless Chromium z ffmpeg Playwright; dowód nie testował Firefoksa ani WebKit (to zakres RS17).
- Nie aktualizowano wpisu w GitHub #2.
