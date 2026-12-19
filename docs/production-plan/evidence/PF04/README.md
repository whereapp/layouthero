# PF04 — Koszt JS ↔ WASM (stage profile)

Karta: [PF04](../../v4/PF.md#pf04) · M5-04 · P0 · Alfa · podstawa dla PF05–PF08/PF11.

## Zakres

Operacja projekcji rozbita na rozłączne etapy mierzone na granicy hosta:
kodowanie (encode), transfer (transferIn + transferOut), layout, raster,
dekodowanie (decode), odczyt bufora (read) i prezentacja (presentation).
Layout i raster są rozdzielone przez projekcję z `raster:false` (parse +
walidacja + layout + lista wyświetlania) i osobne wywołanie `lh_raster`
(rasteryzacja). Każdy etap zawiera narzut własnego wywołania JS↔WASM; segmenty
nie nakładają się. Nowe eksporty WASM: `lh_project`, `lh_raster` (obok
istniejących `lh_open`/`lh_hit`). Harness: `packages/renderer/src/profile.ts`
(`profileRendererOperation`).

## Odbiór

Scena 500 widocznych węzłów, mediana i p95 każdego etapu oraz całości.
Profil przeglądarki: [browser-profile.json](browser-profile.json) (Chromium
160.0.8195.19, produkcyjny bundle Vite, rzeczywista prezentacja
`putImageData`). 60 klatek (59 poprawnych + 1 nieudana), 5 rozgrzewkowych.

Host (pomiar lokalny — nie cel na innym sprzęcie): Intel Core i5-7400
@ 3.00GHz, 4 rdzenie, 23403 MiB RAM, Linux 7.0.0-48-generic x64, Node v22.23.5,
pnpm 9.15.0, rustc 1.100.1, Chromium 160.0.8195.19.

| Etap | mediana [ms] | p95 [ms] |
|---|---:|---:|
| encode | 0,600 | 2,800 |
| transferIn | 0,000 | 0,100 |
| layout | 17,900 | 19,130 |
| raster | 2,400 | 2,610 |
| transferOut | 0,100 | 0,410 |
| decode | 0,400 | 0,500 |
| read | 0,000 | 0,000 |
| presentation | 3,900 | 5,220 |
| **całość** | **26,300** | **34,460** |

Bajty (mediana): wejście 190 804 B (pełny dokument JSON), wyjście 90 857 B
(metadane sceny, bez base64), RGBA 5 184 000 B (1440×900×4).

## Próba negatywna

- Nieudane próbki są zapisywane, nie odrzucane: klatka 10 z viewportem 0×0 →
  `invalid viewport: size must be within 1..=4096 CSS px`, `inputBytes`
  190 799 B zapisane w `failures`. `failedFrames = 1`.
- Harness nie przelicza samego layoutu na FPS: `summary` nie zawiera pola
  `fps`; test asserts `total.p95 >= layout.p95` (całość obejmuje więcej niż
  layout). Mediana layoutu 17,9 ms ≠ budżet klatki 16,7 ms — to osobna metryka
  (PF12), nie „FPS z layoutu”.

## Kroki reprodukcji i rzeczywiste wyniki

```bash
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline
node apps/web/scripts/pf04-browser-profile.mjs
pnpm --filter @layouthero/renderer exec vitest run src/pipeline.test.ts
```

- `pf04-browser-profile.mjs`: `ok: true`, Chromium 160.0.8195.19, zapis
  [browser-profile.json](browser-profile.json).
- `src/pipeline.test.ts` (PF04–PF08): `Test Files 1 passed (1)`,
  `Tests 8 passed (8)`, czas 34,15 s. Test PF04 (Node): 30 klatek, 29 poprawnych
  + 1 nieudana, mediana/p95 każdego etapu ≥ 0, `rgbaMedian = 5 184 000`,
  brak pola `fps`.

Bazowe SHA: `65236f3`. Wejście: syntetyczna scena 500 prostokątów w siatce
28 px na powierzchni 1440×900 (profil `rectangles`). Oczekiwano: mediana/p95
etapów i całości, zapis nieudanych próbek i bajtów, brak FPS z layoutu.
Wynik zgodny.

## Ograniczenia i otwarte bramki

- Pomiar wyłącznie na tym hoście; brak przebiegu na innym sprzęcie/Chromium.
- Etap `layout` obejmuje parse + walidację + listę wyświetlania po stronie
  WASM (nie sam algorytm układu); narzut granicy JS↔WASM jest wewnątrz etapu.
- `transferIn`/`read` poniżej rozdzielczości zegara (0,0 ms mediana) — zapisane
  jako 0, nie jako „brak kosztu”.
- Pełny odbiór budżetu interakcji (p95 ≤ 16,7 ms klatka) należy do PF12 — OPEN.
- Profil nie obejmuje GPU/DPR>1 (ścieżka CPU, DPR 1).