# PF21 — Trzy szerokości po imporcie

**Zadanie:** `PF21` (M2-06, wymaga PF20 i PF02). **Wynik:** każdy z 3 zestawów startowych jest porównany przed i po odtworzeniu z archiwum `.lhproj` przy 390, 768 i 1440 px (9 par obrazów), z identycznymi ID i nadpisaniami. Wariant instancji zmienia się klawiaturą i wraca przez `Ctrl+Z`. Sam podgląd szerokości nie zmienia bazowej rewizji; próba negatywna blokuje odbiór, gdy rewizja by się zmieniła.

## Co sprawdzono

Dla każdego zestawu (`kit-saas`, `kit-commerce`, `kit-mobile`) skrypt [playwright.mjs](./playwright.mjs):

1. Tworzy projekt z zestawu startowego i otwiera Design.
2. Przełącza szerokości klawiaturą na płótnie: `2` → 390, `3` → 768, `4` → 1440 i zapisuje bitmapę kanwy `canvas.lh-canvas-bitmap` (`pf21-<kit>-<width>-before.png`, 390×219, 768×432, 1440×810) oraz jej SHA-256 z pikseli RGBA.
3. Eksportuje projekt przyciskiem **Export .lhproj** i importuje archiwum przez **Importuj .lhproj** na liście projektów jako nowy projekt (nowe `project_id` i `document_id`).
4. Otwiera zaimportowany projekt i tymi samymi klawiszami przechodzi 390/768/1440, zapisując parę `pf21-<kit>-<width>-after.png`.
5. Porównuje pary: identyczny hash pikseli RGBA, identyczne `data-image-layers` (ID węzła obrazu, SHA-256, box), identyczne ID wszystkich węzłów/stron, warianty, nadpisania instancji oraz cały dokument po normalizacji `project_id`/`document_id`.
6. Zapisuje kluczowe zdarzenia klawiatury (`key`, `code`, modyfikatory, tag/rola/etykieta celu) do `keyLog` raportu.

## Macierz 3 × 3

Każda komórka to para obrazów **przed / po imporcie** o jednakowym hashu pikseli (pełny 64-znakowy hash w [pf21-report.json](./pf21-report.json)).

| Zestaw | 390 px (klawisz `2`) | 768 px (klawisz `3`) | 1440 px (klawisz `4`) | Węzły / nadpisania |
|---|---|---|---|---|
| `kit-saas` (SaaS Analytics Studio) | [before](./screenshots/pf21-kit-saas-390-before.png) / [after](./screenshots/pf21-kit-saas-390-after.png) · `309008b3…edb9` | [before](./screenshots/pf21-kit-saas-768-before.png) / [after](./screenshots/pf21-kit-saas-768-after.png) · `fb89525f…61ee` | [before](./screenshots/pf21-kit-saas-1440-before.png) / [after](./screenshots/pf21-kit-saas-1440-after.png) · `c40b5943…6486` | 11 ID, 1 nadpisanie (`Export Report CTA`) |
| `kit-commerce` (Storefront Showcase) | [before](./screenshots/pf21-kit-commerce-390-before.png) / [after](./screenshots/pf21-kit-commerce-390-after.png) · `189b6113…3736` | [before](./screenshots/pf21-kit-commerce-768-before.png) / [after](./screenshots/pf21-kit-commerce-768-after.png) · `750e495e…2259` | [before](./screenshots/pf21-kit-commerce-1440-before.png) / [after](./screenshots/pf21-kit-commerce-1440-after.png) · `1ae4ea26…f6dc` | 7 ID, 1 nadpisanie (`Add to Bag`) |
| `kit-mobile` (Mobile Companion Flow) | [before](./screenshots/pf21-kit-mobile-390-before.png) / [after](./screenshots/pf21-kit-mobile-390-after.png) · `a33fed04…945b` | [before](./screenshots/pf21-kit-mobile-768-before.png) / [after](./screenshots/pf21-kit-mobile-768-after.png) · `7deb3bf0…ad36` | [before](./screenshots/pf21-kit-mobile-1440-before.png) / [after](./screenshots/pf21-kit-mobile-1440-after.png) · `2986f9b4…2344` | 7 ID, 1 nadpisanie (`Get Started CTA`) |

Dla każdego zestawu po imporcie: identyczne ID stron i węzłów (w tej samej kolejności), identyczne warianty (`tone: primary`), identyczne nadpisania instancji (`overrides.text.characters`), identyczny znormalizowany dokument oraz identyczne wpisy warstwy obrazu (SHA-256 zasobu i geometria boxu). Archiwa `.lhproj` zapisane w [archives/](./archives/):

| Zestaw | Archiwum | Rozmiar | SHA-256 |
|---|---|---|---|
| `kit-saas` | [pf21-kit-saas.lhproj](./archives/pf21-kit-saas.lhproj) | 12 058 B | `67692ff3ff3ee4f36345c0f77c5a020dbfafc5e3ea1874fe41a06d940ffbd9a6` |
| `kit-commerce` | [pf21-kit-commerce.lhproj](./archives/pf21-kit-commerce.lhproj) | 9 503 B | `ed38536437128aa8b832139a2013343c9870029541ca87b3f8372194a780b1f6` |
| `kit-mobile` | [pf21-kit-mobile.lhproj](./archives/pf21-kit-mobile.lhproj) | 9 487 B | `18cf38360df1c7ae2c76c815a84fda3387cc53a9c534761fafb5a50950ddb084` |

## Wariant klawiaturą i cofnięcie

Na zaimportowanym projekcie (po porównaniu obrazów) skrypt zaznacza instancję (`Export Report CTA`, `Add to Bag`, `Get Started CTA`), ustawia fokus na polu `tone` w Inspectorze i wysyła `ArrowDown`: `primary` → `secondary`. Autosave zapisuje rewizję 2 z `variant.tone = "secondary"`. Potem `Ctrl+Z` (`Control` + `z`) cofa do `primary` i zapisuje rewizję 3. Zapis klawiszy z każdego zestawu:

```text
phase=variant-and-undo  ArrowDown  targetTag=SELECT
phase=variant-and-undo  Control    ctrlKey=true
phase=variant-and-undo  z          ctrlKey=true
```

Dodatkowo `keyLog` zawiera wszystkie klawisze szerokości (`2`, `3`, `4`, cel: `DIV role=application aria-label="Design canvas"`) dla obu wersji projektu — łącznie 27 zdarzeń (3 zestawy × (2 × 3 szerokości + 3 klawisze wariantu/undo)).

## Próba negatywna — podgląd nie zmienia bazowej rewizji

Zmiana szerokości podglądu (390 → 768 → 1440) nie wykonuje komendy dokumentu. Dla każdego projektu skrypt odczytuje z IndexedDB `documentRevision` i `storageRevision` przed i po pętli podglądu:

| Zestaw | Źródło: przed → po | Po imporcie: przed → po |
|---|---|---|
| `kit-saas` | 1 → 1 | 1 → 1 |
| `kit-commerce` | 1 → 1 | 1 → 1 |
| `kit-mobile` | 1 → 1 | 1 → 1 |

Bramka odbioru `previewRevisionGate(before, after)` przepuszcza tylko równe rewizje. Próba negatywna podstawia `before=1, after=2` i dostaje `{ ok: false, blocked: true, reason: "preview changed base revision: before 1, after 2" }` — zmiana bazowej rewizji przez sam podgląd blokuje odbiór. Ten sam warunek sprawdza test jednostkowy `designWidths.test.tsx`.

## Testy i komendy

```sh
pnpm --filter web exec vitest run src/routes/designWidths.test.tsx
# 1 passed (klawisze 2/3/4, aria-pressed, brak zmiany rewizji; podgląd wariantu bez mutacji)

pnpm --filter web run build
# PASS (ostrzeżenie Vite o chunku > 500 kB)

node docs/production-plan/evidence/PF21/playwright.mjs
# ok: true, macierz 3 x 3 (9/9 passed), 3/3 warianty klawiatury passed,
# negative passed, 0 błędów konsoli/strony/HTTP, 0 zewnętrznych żądań
```

Raport: [pf21-report.json](./pf21-report.json) — `matrix` (3 wiersze × 3 komórki z hashami przed/po i ścieżkami PNG), `kits` (ID projektów/dokumentów, archiwa, ID węzłów, nadpisania, warianty, rewizje podglądu), `keyboardVariants` (rewizje i klucze), `keyLog`, `previewRevisionGate`.

## Ograniczenia

- Pary obrazów to bitmapy kanwy renderera (`canvas.lh-canvas-bitmap`), a nie pełnoekranowe zrzuty UI; zrzuty pełnego ekranu zapisano tylko dla stanu po zmianie wariantu (`pf21-<kit>-variant-secondary.png`).
- Test jednostkowy w jsdom nie renderuje pikseli; pary obrazów i klawiatura w prawdziwym Chromium są potwierdzone skryptem Playwright.
- Porównanie dokumentów normalizuje wyłącznie `manifest.project_id` i `manifest.document_id` (nowe ID po imporcie); pozostałe pola, w tym ID stron/węzłów, tokenów, komponentów, warianty i nadpisania, muszą być równe.
- Nie aktualizowano wpisu w GitHub #2; proponowany komentarz: `PF21 DONE — 3 zestawy × 3 szerokości (390/768/1440) przed i po imporcie .lhproj, 9 par obrazów z identycznymi ID i nadpisaniami, wariant klawiaturą + Ctrl+Z, podgląd nie zmienia bazowej rewizji; dowód docs/production-plan/evidence/PF21/README.md; następne DS14 / C2-05`.
