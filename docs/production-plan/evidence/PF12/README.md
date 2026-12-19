# PF12 — Budżet interakcji K07

Karta: [PF12](../../v4/PF.md#pf12) · M5-04 · P0 · Alfa · wymaga PF11.

- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, MemTotal 23964884 kB (raport: 23403 MiB)
- Toolchain: Node v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19 (Playwright, headless), `lh_adapter.wasm` 6806772 B
- Viewport: 1440×900, dokument 500 węzłów (`rect-0`… plus ramka)
- Status: **OPEN** — p95 klatki nie spełnia ≤16,7 ms. Średnia nie zamyka bramki.

## Pomiar

```sh
node apps/web/scripts/pf12-k07-benchmark.mjs
```

Surowe próbki: [k07-chromium-report.json](k07-chromium-report.json) (`measuredAt` 2026-12-19T18:20:19-ish, plik z tego przebiegu).

`visibleFrameMs` to czas od zdarzenia do następnego `requestAnimationFrame` (nie czas samego rysowania). `drawMs` to `CanvasRenderingContext2D.putImageData`. `commandMs` to `previewCanvasCommand` / `applyCanvasCommand`.

| Interakcja | klatka p95 | rysowanie p95 | komenda p95 | status |
|---|---:|---:|---:|---|
| pan (32× wheel) | 18.2 ms (n=32, mean 16.213, p50 16.6) | brak próbek (n=0) | brak próbek (n=0) | OPEN |
| zoom (32× ctrl+wheel) | 18.4 ms (n=32, mean 16.397, p50 16.6) | brak próbek (n=0) | brak próbek (n=0) | OPEN |
| drag (wybór Item 1, 32 ruchy + puszczenie) | 49.806 ms (n=33, mean 40.289, p50 33.395, max 236.373) | 3.2 ms (n=1) | 23.3 ms (n=2, max 23.3) | OPEN |

Cele: klatka p95 ≤16,7 ms, rysowanie p95 ≤12 ms, komenda p95 <100 ms.

Pan i zoom przesuwają kamerę CSS i nie wołają `putImageData` ani komendy dokumentu. Drag wykonał `Resized Item 1 at revision 2` (uchwyt trafiony przy małym prostokącie na zoomie 0,279). Rysowanie i komenda drag są w budżecie; klatka nie.

## Próba negatywna

`packages/renderer/src/k07Budget.test.ts`: 18 szybkich próbek i 2 ogony zostawiają status `OPEN`, gdy p50 i średnia są w budżecie, a p95 nie. Ten sam reguła jest w raporcie Chromium: pan ma mean 16.213 ≤16,7 i p95 18.2, więc status zostaje OPEN.

```sh
pnpm --filter @layouthero/renderer exec vitest run src/k07Budget.test.ts
```

- 1 file, 2 tests passed (wspólny przebieg renderera: 10/10).

## Ograniczenia

- Headless Chromium, nie panel 144 Hz i nie przeglądarka z użytkownikiem. Ta bramka sprzętowa zostaje OPEN.
- `visibleFrameMs` zawiera oczekiwanie na następną klatkę (~16,7 ms przy 60 Hz), więc próg 16,7 ms jest na tej definicji prawie zawsze na granicy.
- Maszyna była współdzielona z innymi kompilacjami Rusta.
