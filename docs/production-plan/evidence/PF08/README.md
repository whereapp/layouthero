# PF08 — Odrzucanie poza widokiem (off-view culling)

Karta: [PF08](../../v4/PF.md#pf08) · M5-04 · P1 · Alfa · wymaga PF07.

## Zakres

Indeksowanie widocznych ramek z marginesem efektów. Rust: `lh-render`
`cull_items(items, extents, surface)` zatrzymuje elementy, których granice
powiększone o margines efektu przecinają powierzchnię; elementy o
`EffectExtent::Unknown` nigdy nie są odrzucane. `item_bounds` liczy granice
ink po transformacji. `ProjectionSession` woła `cull_for_frame` przed
rasteryzacją (ścieżka interakcji); `FrameStats.drawn`/`culled` raportują
faktycznie narysowane vs odrzucone. Nieznany zasięg efektu wyłącza culling.
Legacy `lh_open` nie culluje (parytet pikseli).

## Odbiór

W 50 tys. węzłów pokaż 500 i policz faktycznie narysowane; porównaj z pełnym
renderem (`src/pipeline.test.ts`, „draws only the visible subset of 50k nodes…”):

- 500 widocznych prostokątów w 1440×900 + 49 500 daleko poza widokiem
  (x,y ≥ 100 000). `projectFrame`: `stats.drawn < 1000`,
  `stats.culled > 40 000`, `drawn + culled === 50 000`.
- SHA-256 RGBA ścieżki z cullingiem == RGBA ścieżki legacy `project` (bez
  cullingu) — culling nie zmienia widocznych pikseli.
- Rust: `pf08_culling_drops_offview_and_pixels_match_full_render` — 200
  odrzuconych, 1 zatrzymany, RGBA == pełny render.

## Próba negatywna

Obiekt spoza widoku rzucający widoczny cień musi pozostać:

- Rust `pf08_offview_shadow_caster_is_retained`: caster poza widokiem
  (x=-80) z marginesem efektu 60 px + cień sięgający do widoku →
  `culled === 0`, oba elementy zatrzymane, piksel cienia w widoku namalowany.
- Rust `pf08_unknown_extent_is_never_culled`: element poza widokiem z
  `EffectExtent::Unknown` → `culled === 0`.
- Rust `pf08_partially_visible_node_is_kept`: węzeł częściowo w widoku →
  zatrzymany.

## Kroki reprodukcji i rzeczywiste wyniki

Host: jak PF04. Bazowe SHA `65236f3`.

```bash
cargo test --locked -p lh-render --offline pf07_pf08
pnpm --filter @layouthero/renderer exec vitest run src/pipeline.test.ts
```

- `lh-render` `pf07_pf08`: `6 passed; 0 failed` (4 testy PF08).
- TS `src/pipeline.test.ts`: `8 passed (8)` (w tym test PF08 50k).

Wejście: 50 000 węzłów (500 widocznych), 1440×900. Oczekiwano: narysowane
≈ widoczne, odrzucone ≈ 49 500, piksele == pełny render, cień poza widokiem
zachowany. Wynik zgodny. Statystyki: `FrameStats.drawn`/`culled`.

## Ograniczenia i otwarte bramki

- Culling działa na ścieżce interakcji (`lh_project`/`lh_raster`/`lh_patch`);
  legacy `lh_open` rysuje wszystko (parytet). Zrzut ekranu porównawczy na
  urządzeniu — OPEN (dowód pikselowy jest bajtowy w teście).
- Margines efektu dla malowanych węzłów = 0 (model bez pól cienia); cień jako
  osobny element ink i margines castera przetestowane syntetycznie w
  `lh-render`. Rzeczywiste efekty dokumentu — OPEN (PF07).
- Culling nie jest indeksem przestrzennym (liniowe przejście po liście);
  przy 50k węzłów koszt przejścia jest poza rasterem. Indeks przestrzenny
  (np. siatka) to dalsza optymalizacja — OPEN.