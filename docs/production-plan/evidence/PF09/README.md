# PF09 — Cache tekstu

Karta: [PF09](../../v4/PF.md#pf09) · M5-04 · P1 · Alfa · wymaga PF04.

- Implementation commit: `06fa7d3`
- Re-verified after merge parent: `878ad2e` (`git merge-base --is-ancestor cc804e8 HEAD` → `based-ok`)
- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, MemTotal 23964884 kB
- Toolchain: Node v22.23.5, pnpm 9.15.0, rustc 1.100.1 (20ddd0171 2026-11-25), cargo 1.100.1
- Status: PASS (unit tests). WASM byte size is recorded in the build log for this verification, not copied from the earlier draft.

## Zakres

`TextCache` / `FontCatalog` w `benchmarks/native/text/src/cache.rs` kluczują pomiar akapitu i shaping po foncie, wersji fontu, osiach zmienności, języku, kierunku, rozmiarze, szerokości i treści (shaping dodatkowo po początku). LRU ma domyślnie 1024 wpisy. `load_font` podnosi wersję fontu i oznacza `font_dirty`, więc kolejny `patch` nie rysuje metryk zamiennika. Layout i `ProjectionSession` używają tego samego cache.

## Odbiór i próba negatywna

Uruchomione na tym hoście:

```sh
cargo test --locked -p lh-text -p lh-layout -p lh-adapter --offline -- --test-threads=4
```

| Crate | Wynik | Czas testów |
|---|---|---|
| `lh-text` | 12 passed; 0 failed | 0.05s |
| `lh-layout` | 19 passed; 0 failed | 0.04s |
| `lh-adapter` | 32 passed; 0 failed | 0.53s |

Odbiór:

- `pf09_repeat_measurement_and_shaping_hit_cache_byte_identical` — drugi pomiar i drugi shaping to trafienia (`measure_hits = 1`, `shape_hits = 1`), metryki i kontury bit-identyczne z przebiegiem bez cache.
- `pf09_mutating_every_key_component_invalidates_and_matches_uncached` — zmiana fontu, osi, języka, kierunku, szerokości i treści daje pudło i wynik bit-identyczny z przebiegiem bez cache.
- `pf09_layout_reuses_text_cache_across_runs` i `pf09_session_patch_reuses_text_cache_and_load_font_invalidates` — ponowny layout i `patch` trafiają w cache.

Próba negatywna:

- `pf09_negative_loaded_font_never_returns_cached_substitute_metrics` — po `load_font` zapytanie nie zwraca metryk zamiennika.

`lh-render`: 16 passed; 0 failed; 0.06s (ten sam przebieg `cargo test`, bez regresji PF07/PF08).

## Ograniczenia

- Wbudowany Inter-Regular nie ma tabeli `fvar`. Oś zmienności zmienia klucz i wywołuje `Font::with_variations`; wpływ na metryki zależy od fontu z `fvar`.
- Pomiar w przeglądarce dla tego cache nie jest osobną bramką PF09. Bramka sprzętowa interakcji pozostaje przy PF12.
