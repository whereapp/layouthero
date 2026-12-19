# ED03 — Schowek systemowy

**Zadanie:** ED03 (M2-02). **Wynik:** rozpoznawanie tekstu, bitmapy i SVG ze schowka systemowego z walidacją importu i odrzucaniem niedozwolonego SVG bez tworzenia warstwy ani żądania sieciowego.

## Zakres

- `packages/core/src/clipboard.ts` (reuse istniejących modułów zasobów/importu):
  - `validateClipboardSvg()` korzysta z `sanitizeSvg()` i `validateSvgXml()`; odrzuca SVG z diagnostyką `unsupported` lub dowolnym wpisem diagnostycznym, a także z zewnętrznym odwołaniem `http(s)://` / `//` w `href`, `xlink:href`, `src` lub `url(...)`.
  - `importSystemClipboard()` klasyfikuje wpisy w oryginalnej kolejności na `text`, `bitmap` (PNG/JPEG przez `validateImage()` i `MAX_ASSET_BYTES`), `svg` (sanityzowany SVG przez `sha256Hex()`); łączy nazwę, MIME, wymiary i SHA-256. Odrzucone wpisy trafiają do `rejected` z powodem.
  - `planSystemClipboardPaste()` buduje operacje `CreateNode` w kolejności wejścia i manifest tylko nowych zasobów (`targetAssetHashes`).
- `apps/web/src/editor/clipboardSession.ts`: `readSystemClipboardItems()` czyta `navigator.clipboard.read()` (tekst, PNG/JPEG, SVG) z fallbackiem do `readText()`; przy odmowie zwraca `null`.
- `apps/web/src/editor/useClipboard.tsx`: nasłuch `window` `paste`, zbieranie `event.clipboardData.items`/`files` w kolejności, wywołanie `importSystemClipboard()` i `planSystemClipboardPaste()`, zapis nowych zasobów przez `assetPersistence.save()`, komunikat `Wklejono z systemowego schowka: ...` lub `Odrzucono dane ze schowka: ...`. Brak wywołań sieciowych.

## Odbiór

- **Wejście:** zdarzenie `paste` z dwoma wpisami w kolejności: plik PNG 64×32 (`shot.png`) oraz tekst SVG 48×24 (`<svg ...><rect .../></svg>`); dokument docelowy pusty; `fetch` w teście zawsze odrzuca (wasm niedostępny), a licznik wywołań jest sprawdzany.
- **Oczekiwanie:** powstają dwie warstwy `image` w tej samej kolejności, z wymiarami `[64,32]` i `[48,24]`; zasoby zapisane w IndexedDB; brak żądań sieciowych.
- **Wynik:** test web ED03 zaliczony: rewizja 1 → 2, nazwy `["shot.png", "SVG"]`, wymiary `[[64,32],[48,24]]`, `asset_ref` PNG równy SHA-256 wejścia, `asset_ref` SVG poprawnym 64-znakowym skrótem, `repo.listProjectAssets` zwraca 2 zasoby, komunikat `Wklejono z systemowego schowka: bitmapa, SVG.`.
- Test core: `imports PNG and SVG in order with validated dimensions`, `imports external text as a text node without touching other entries` zaliczone.

## Próba negatywna

- **Wejście (dwa warianty w jednym zdarzeniu `paste`):**
  1. `<svg><script>alert(1)</script><rect .../></svg>` (niedozwolony element),
  2. `<svg ...><image href="https://evil.example/tracker.png" .../></svg>` (zewnętrzne odwołanie sieciowe).
- **Oczekiwanie:** żadna warstwa nie powstaje, rewizja bez zmian, brak nowych żądań sieciowych.
- **Wynik:** test web ED03 zaliczony: komunikat `Odrzucono dane ze schowka: ...`, rewizja nadal 2, liczba węzłów nadal 2, liczba wywołań `fetch` bez zmian, brak elementu `img[src^="http"]`. Test core `rejects disallowed SVG without creating nodes or making network requests` potwierdza 0 zaakceptowanych i 2 odrzucone wpisy; test `rejects malformed bitmaps and unsupported types` potwierdza odrzucanie uszkodzonych bitmap i nieobsługiwanych typów.

## Uruchomione polecenia (2026-12-19)

```sh
pnpm --filter @layouthero/core exec vitest run src/clipboard.test.ts
# Tests  15 passed (15)

pnpm --filter web exec vitest run src/editor/clipboard.test.tsx
# Tests  6 passed (6)

pnpm run typecheck
# TYPECHECK_EXIT=0
```

## Ograniczenia i otwarte bramy

- Karta wymaga dowodu `E2E i log sieci`. **Realny E2E w przeglądarce i log sieci z Chromium nie zostały wykonane** — Chromium nie jest zainstalowany w tym środowisku. Dowód obejmuje test integracyjny w jsdom (zdarzenie `paste` z mockiem `DataTransfer` + brak wywołań `fetch`) oraz testy jednostkowe core. Realny E2E i zrzut/log sieci przeglądarki pozostają **OPEN**.
- `navigator.clipboard.read()` w przeglądarce może wymagać zgody użytkownika; przy odmowie używany jest schowek sesji (patrz ED01).
- Brak przeglądu wizualnego i aktualizacji GitHub #2 / trackera — OPEN.
