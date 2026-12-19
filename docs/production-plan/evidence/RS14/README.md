# RS14 — Pełna sesja offline

**Baza:** `343392c` (worktree `t3-11ff861d-07f8a239892d5505`, branch `work`).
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

Dowód z [rs14-report.json](./rs14-report.json) (Chromium 140.0.7339.16, Playwright 1.55.0, 2026-12-19):

```json
{
  "ok": true,
  "cache": {
    "version": "21c21345739f",
    "cacheName": "layouthero-shell-21c21345739f",
    "cachedFiles": [
      "/__lh_offline_meta__",
      "/assets/index-2h7-izmE.css",
      "/assets/index-CLXynz1K.js",
      "/index.html",
      "/lh_adapter.wasm"
    ]
  }
}
```

Kroki w [playwright.mjs](./playwright.mjs):

1. `first-online-run-precache` — pierwsze uruchomienie online `GET /projects`, rejestracja `/sw.js`, utworzenie cache `layouthero-shell-21c21345739f` z `/index.html`, CSS, JS i `/lh_adapter.wasm`; `meta[name="lh-app-version"]` równa wersji cache.
2. `offline-restart-create-and-edit` — zamknięcie procesu Chromium i ponowne uruchomienie tego samego profilu z `context.setOffline(true)`. `GET /projects` (200, `fromServiceWorker: true`), utworzenie projektu `RS14 Offline`, wejście w Design, ramka `Frame 1` zapisana jako `storageRevision: 2`, `documentRevision: 2`. Wszystkie 4 żądania offline przyszły z service workera; WASM pobrany jako `/lh_adapter.wasm?v=21c21345739f`.
3. `offline-export-lhproj` — przy odłączonej sieci przycisk `Export .lhproj` pobrał `RS14_Offline.lhproj` (1702 B): kontener wpisów `manifest.json` i `document.json`, `archive_version: 1`, tytuł `RS14 Offline`, rewizja dokumentu 2, węzeł `Frame 1`. Artefakt: [rs14-offline-export.lhproj](./rs14-offline-export.lhproj). Zrzut: [rs14-offline-export.png](./rs14-offline-export.png).
4. Nagrania wideo: [rs14-online-precache.webm](./rs14-online-precache.webm), [rs14-offline-session.webm](./rs14-offline-session.webm). Pełny rejestr żądań online i offline jest w `rs14-report.json` (`requests.onlineFirstRun`, `requests.offlineRestart`).

## Próba negatywna — pierwsze uruchomienie bez cache wyjaśnia wymagania

- Test jednostkowy `RS14 offline support requirements` → `shows an explicit requirement message instead of an empty shell on first launch without a cache`: brak `serviceWorker`/`caches`/`indexedDB` ustawia stan `unsupported` i renderuje `data-testid="offline-requirements"` z tekstem: „Tryb offline wymaga pierwszego uruchomienia online w przeglądarce z service worker, Cache Storage i IndexedDB. Po pierwszym poprawnym uruchomieniu powłoka, WASM, fonty systemowe i pliki lokalne zostają w pamięci cache.”
- Krok Chromium `first-launch-without-cache-explains-requirements` — czysty profil z `navigator.serviceWorker = undefined`: strona `/projects` renderuje się, a baner `offline-requirements` pokazuje ten sam tekst wymagań zamiast pustego ekranu (`requirementsText` w raporcie).
- Inline fallback w `index.html` pokazuje komunikat po 4 s, jeżeli moduł główny nie wystartował (np. brak pliku JS przy pierwszym uruchomieniu offline, gdy `index.html` jest jeszcze dostępny).

## Komendy i wyniki (2026-12-19)

```sh
pnpm --filter web exec vitest run src/offline/offline.test.tsx
# 1 file passed, 10 tests passed

pnpm --filter web run lint
# exit 0

pnpm --filter web run build
# exit 0; dist/sw.js 5.31 kB, dist/lh_adapter.wasm 6,670.25 kB, index JS 888.22 kB (ostrzeżenie Vite o chunku > 500 kB)

timeout 300 node docs/production-plan/evidence/RS14/playwright.mjs
# ok: true, 4/4 kroki passed, brak błędów strony/konsoli/nieudanych żądań HTTP
```

## Ograniczenia i otwarte bramy

- Pierwsze uruchomienie całkowicie offline bez wcześniejszej wizyty online nie może zostać obsłużone przez service worker (przeglądarka nie ma jeszcze żadnego skryptu SW ani `index.html`); przeglądarka pokazuje wtedy własny błąd sieci. Zaimplementowany komunikat wymagań obejmuje przypadek braku obsługi SW/Cache/IndexedDB oraz fallback, gdy `index.html` się załaduje, a moduł aplikacji nie. Zimny start offline z zerowym cache pozostaje **OPEN** (ograniczenie platformy web).
- Aplikacja nie używa plików webfont (CSS korzysta z fontów systemowych), więc precache obejmuje HTML, JS, CSS i WASM, a nie pliki fontów. **OPEN** dla przyszłych fontów webfont.
- Nagrania wideo powstały w headless Chromium z ffmpeg Playwright; dowód nie testował Firefoksa ani WebKit (to zakres RS17).
- Nie aktualizowano wpisu w GitHub #2.
