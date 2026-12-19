# PF07 — Brudne prostokąty (dirty rectangles)

Karta: [PF07](../../v4/PF.md#pf07) · M5-04 · P1 · Alfa · wymaga PF04.

## Zakres

Patch odświeża tylko połączone stare i nowe granice zmienionych węzłów
(z marginesem efektu), zamiast całej powierzchni. Rust: `lh-render` dodaje
`Rasterizer::redraw_regions` (czyści region i odtwarza pełną listę wyświetlania
przyciętą do regionu — wynik pikselowo identyczny z pełnym przerysowaniem
wewnątrz regionu, poza nim nietknięty), `from_raw` (owinięcie istniejącego
bufora), `EffectExtent` (`Margin(f32)` / `Unknown`). `ProjectionSession::patch`
liczy `dirty_regions` (stare ∪ nowe granice zmienionych węzłów, przycięte do
powierzchni, scalone) i odświeża tylko je; `FrameStats.dirtyRects`,
`pixelsRedrawn`, `fullRedraw` raportują zakres. Nieznany zasięg efektu
(nieobsługiwane pole dokumentu/węzła) → `full_redraw` całej powierzchni.

## Odbiór

Przesunięcie karty na wzorzystym tle — brak śladów względem pełnego
przerysowania:

- TS (`src/pipeline.test.ts`, „moving a card on a patterned background…”):
  tło szachownica 10×10 + karta; ruch karty (20,20)→(90,70) przez `applyBatch`
  i `patchFrame`. `stats.fullRedraw === false`, `dirtyRects.length > 0`,
  `pixelsRedrawn < 200*200`. SHA-256 RGBA patcha == RGBA pełnej projekcji.
- Rust (`pf07_pf08_tests`): `pf07_dirty_redraw_equals_full_render_on_patterned_background`
  — `redraw_regions` == `rasterize` bajt w bajt; `pf07_dirty_redraw_with_effect_margin_equals_full_render`
  — margines cienia 8 px pokryty przez region, wynik == pełny.
- Rust patch: `pf06_patch_uses_dirty_rects_not_full_redraw` — `full_redraw`
  false, `dirty_rects` niepuste, `pixels_redrawn < 200*200`.

## Próba negatywna

Dla nieznanego zasięgu efektu odśwież całą powierzchnię:

- TS („refreshes the whole surface for an unknown effect extent”): węzeł z
  nieobsługiwany polem `shadow` → `patchFrame` → `stats.fullRedraw === true`,
  `dirtyRects === []`.
- Rust: `pf07_unknown_effect_extent_forces_full_redraw` — dokument z polem
  `shadow` → patch → `full_redraw` true, `dirty_rects` puste.

## Kroki reprodukcji i rzeczywiste wyniki

Host: jak PF04. Bazowe SHA `65236f3`.

```bash
cargo test --locked -p lh-render --offline pf07_pf08
cargo test --locked -p lh-adapter --offline pf06_patch
pnpm --filter @layouthero/renderer exec vitest run src/pipeline.test.ts
```

- `lh-render` `pf07_pf08`: `6 passed; 0 failed`.
- `lh-adapter` `pf06_patch`: `5 passed; 0 failed`.
- TS `src/pipeline.test.ts`: `8 passed (8)` (w tym 2 testy PF07).

Wejście: szachownica 200×200 + karta 40×30; ruch o (70,50). Oczekiwano: brak
śladów (RGBA == pełny), częściowe odświeżenie, pełne odświeżenie przy
nieznanym efekcie. Wynik zgodny. Mapa obszarów: `FrameStats.dirtyRects`
(zwracane w odpowiedzi `lh_patch`).

## Ograniczenia i otwarte bramki

- Aktualny model farby to `Solid`/`None` — margines efektu wynosi 0 dla
  malowanych węzłów; mechanizm marginesu i `Unknown` jest przetestowany
  syntetycznie w `lh-render` (cień jako osobny element ink). Model dokumentu
  nie ma jeszcze pól cienia/obrysu/maski; ich rzeczywiste wiązanie — OPEN.
- Nieznany zasięg jest wyzwalany przez nieobsługiwane pola (istniejąca ścieżka
  `UNSUPPORTED_FIELD`), konserwatywnie wymuszając pełne odświeżenie.
- `dirty_regions` emituje stare i nowe granice osobno i scala nakładające się;
  daleki ruch daje dwa regiony (erase + draw), nie jeden duży prostokąt.