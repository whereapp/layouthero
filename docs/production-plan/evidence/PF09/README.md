# PF09 — Cache tekstu

- Base SHA: `9bae229`
- Host / Toolchain: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz (4 threads), Node v22.23.5, pnpm 9.15.0, rustc 1.100.1, cargo 1.100.1
- Status: PASS

## Zakres i implementacja

- `benchmarks/native/text/src/cache.rs`:
  - `TextDirection` (`Auto`, `Ltr`, `Rtl`), `TextStyleOptions` (`variation_axes`, `language`, `direction`).
  - `FontCatalog`: rejestr czcionek i tymczasowych zamienników (`register_pinned_substitute`, `load_font`, `register_chain`, `register_font`) z licznikiem wersji per font i globalną epoką katalogu.
  - `TextCacheKey`: `font_id`, `font_version`, `is_substitute`, `chain_hashes`, znormalizowane `variation_axes` (bity IEEE-754 z kanonicznym `-0.0`), `language`, `direction`, `font_size_bits`, `max_width_bits`, `text` (a dla `shape_ink` dodatkowo `origin_x_bits`, `origin_y_bits`).
  - `TextCache`: ograniczony bufor LRU (`max_entries = 1024` domyślnie) dla pomiaru akapitu (`measure_paragraph`) i konturów glifów (`shape_ink`) wraz z licznikami `TextCacheStats` oraz unieważnianiem `invalidate_font` i automatycznym czyszczeniem przestarzałych wersji fontów.
- `benchmarks/native/text/src/lib.rs`:
  - Obsługa osi zmienności (`FontEntry::from_bytes_with_axes` przez `Font::with_variations`), języka (`buffer_with_language` przez `sigilbuzz::Buffer::set_language`) i kierunku Bidi (`BidiParagraph::new(..., style.direction.as_bidi())`) w `measure_paragraph_with_chain_opts` i `shape_ink_with_chain_opts`.
- `benchmarks/native/layout/src/lib.rs`:
  - Integracja `FontCatalog` i `TextCache` w `LayoutEngine` (`measure_text_node_cached`, `run_layout_cached`).
- `benchmarks/native/adapter/src/projection.rs`:
  - Integracja `FontCatalog` i `TextCache` w `ProjectionSession` (współdzielone przez `open_profile`, `open_frame` i `patch`; zwalniane w `dispose()`), z metodami `text_cache_stats()` i `load_font()` (unieważniającą wpisy cache i oznaczającą `font_dirty`).

## Odbiór i próba negatywna

1. **Odbiór (powtórne pomiary i unieważnianie każdej składowej klucza)**:
   - `pf09_repeat_measurement_and_shaping_hit_cache_byte_identical`: ponowny pomiar i shaping zwracają trafienia (`measure_hits = 1`, `shape_hits = 1`), a każde pole metryk (`to_bits()`) i współrzędna konturów jest identyczna co do bajtu z wynikiem niebuforowanym.
   - `pf09_mutating_every_key_component_invalidates_and_matches_uncached`: niezależna zmiana każdej ze składowych klucza (`font`, `variation_axis`, `language`, `direction`, `width`, `text`) powoduje pudło cache i zwraca wynik identyczny co do bajtu z przebiegiem niebuforowanym.
   - `pf09_layout_reuses_text_cache_across_runs` (`lh-layout`) i `pf09_session_patch_reuses_text_cache_and_load_font_invalidates` (`lh-adapter`): ponowne uruchomienie layoutu i `patch` trafiają w cache bez dryfu metryk ani konturów.
2. **Próba negatywna (załadowanie właściwego fontu po zastępczym)**:
   - `pf09_negative_loaded_font_never_returns_cached_substitute_metrics`: tymczasowy zamiennik `Inter-Regular` dla ID `"brand-display"` trafia w cache (`measure_hits = 1`); po `catalog.load_font("brand-display", Amiri-Regular, ...)` kolejne zapytanie natychmiast omija wpis zamiennika, liczy `measure_misses = 2` i zwraca metryki `Amiri-Regular` identyczne co do bajtu z wynikiem niebuforowanym (nigdy metryk zamiennika).

## Polecenia i wyniki

```sh
cargo test --locked -p lh-text -p lh-layout -p lh-adapter --offline
```
- `lh-text`: `12 passed; 0 failed` (0.02s)
- `lh-layout`: `19 passed; 0 failed` (0.01s)
- `lh-adapter`: `31 passed; 0 failed` (0.16s)

```sh
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline
```
- `Finished release profile [optimized] target(s) in 38.73s` (`target/wasm32-unknown-unknown/release/lh_adapter.wasm`, 6748426 B)

```sh
pnpm --filter web exec vitest run src/canvas/canvas.wasm.test.ts
```
- `Test Files 1 passed (1)`, `Tests 13 passed (13)` (w tym zgodność bajtowa wzorców PNG `M2-01.03`)

## Ograniczenia

- Wbudowany `Inter-Regular.ttf` jest fontem statycznym; wpływ `variation_axes` na metryki poza zmianą klucza i wywołaniem `Font::with_variations` zależy od obecności tabeli `fvar` w załadowanym foncie.
