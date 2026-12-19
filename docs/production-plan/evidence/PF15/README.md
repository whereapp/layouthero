# PF15 — Limity K12

Karta: [PF15](../../v4/PF.md#pf15) · M5-04 · P0 · Alfa · wymaga PF04.

- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, 23403 MiB
- Klasa: `desktop-i5-7400-4c-24g-linux-x64`
- Chromium 160.0.8195.19 headless, Node v22.23.5, `lh_adapter.wasm` 6806772 B
- Scena: 500 węzłów, identyczny JSON dla zimnego i ciepłego startu, PNG eksportu 33923 B
- Status: **pass** dla tej klasy. Inna klasa sprzętu: **unassessed**.

## Pilot i zamrożenie

```sh
PF15_PILOT=1 node apps/web/scripts/pf15-k12-benchmark.mjs
```

Pilot `2026-12-19T18:38:11.531Z` ([pilot-measurements.json](pilot-measurements.json)):

| Metryka | Pilot |
|---|---:|
| coldStartMs (UI, świeży kontekst do „Renderer ready.”) | 1166.418 |
| warmStartMs (reload w tym samym kontekście) | 457.177 |
| steadyRssBytes (GNU time `%M` inspect) | 8413184 |
| peakRssBytes (max inspect i render) | 23068672 |
| steadyHeapBytes (max sterty JS zimny/ciepły) | 10089308 |
| exportPngMs (`lh-cli render` 1440×900) | 63.38 |

Limity w [k12-budgets.v1.json](k12-budgets.v1.json) to `ceil(pilot × 1.5)`, zapisane przed przebiegiem odbioru. Wzór nie był zmieniany po odbiorze.

## Odbiór

```sh
node apps/web/scripts/pf15-k12-benchmark.mjs
```

Przebieg `2026-12-19T18:38:24.337Z` ([k12-report.json](k12-report.json)), `budgetVersion` `k12-v1`, `overall: pass`:

| Metryka | Limit | Pomiar | Ocena |
|---|---:|---:|---|
| coldStartMs | 1750 | 684.856 | pass |
| warmStartMs | 686 | 538.211 | pass |
| steadyRssBytes | 12619776 | 8142848 | pass |
| peakRssBytes | 34603008 | 23461888 | pass |
| steadyHeapBytes | 15133962 | 7342880 | pass |
| exportPngMs | 96 | 41.301 | pass |

Zimny start UI 684.856 ms, ciepły 538.211 ms, ta sama scena.

## Próba negatywna

`negativeMissingClass` dla `unregistered-laptop-x`: `overall: unassessed`, `rated: false`, `reason: missing_hardware_class`. Brak profilu oznacza brak oceny.

`packages/renderer/src/k12Budget.test.ts`: klasa spoza budżetu i profil bez limitu zostają `unassessed`; brak pomiaru przy istniejącym limicie też nie daje oceny `pass`.

## Ograniczenia

- Jedna klasa sprzętu. Inne maszyny, prawdziwy profil przeglądarki poza headless i cold start systemu po reboocie — OPEN.
- `steadyRssBytes` to max RSS jednego `inspect`, nie średnia po czasie. `steadyHeapBytes` to większa z dwóch migawek `Runtime.getHeapUsage` po starcie, nie plateau po wielu minutach.
- `%M` z GNU time jest w KiB i jest mnożone ×1024.
