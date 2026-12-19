# PF13 — Skala edytora

Karta: [PF13](../../v4/PF.md#pf13) · M5-04 · P1 · Alfa · wymaga PF12.

- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, 23403 MiB
- Toolchain: Node v22.23.5, Chromium 160.0.8195.19 headless, `lh-cli` release, `lh_adapter.wasm` 6806772 B
- Measured at: 2026-12-19T18:37:44.888Z
- Surowe przebiegi: [scale-matrix-report.json](scale-matrix-report.json)
- Status: PASS dla CLI 500/5k/50k i UI 500/5k. UI 50k to timeout na otwarciu — raportowany osobno, nie wliczony do p95.

## Polecenie

```sh
node apps/web/scripts/pf13-scale-benchmark.mjs
```

CLI: `inspect` (open / TTFI), odczyt JSON (select), `apply --dry-run` (edit), `apply` (save). Limit kroku 20 s.
UI: otwarcie Design do „Renderer ready.”, wybór Item 1, `UpdateNode` geometrii, `toJson` do `localStorage`. Limit kroku 25 s. UI 50k ma jeden przebieg.

## Macierz (p95 z ukończonych przebiegów)

| Skala | Host | open p95 | select p95 | edit p95 | save p95 | TTFI p95 | pamięć max | wynik |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 500 | cli | 33.52 ms | 0.021 ms | 133.401 ms | 92.54 ms | 33.52 ms | RSS 8937472 B | 3/3 completed |
| 5000 | cli | 144.15 ms | 0.017 ms | 284.084 ms | 585.927 ms | 144.15 ms | RSS 43130880 B | 3/3 completed |
| 50000 | cli | 1137.746 ms | 0.026 ms | 7962.464 ms | 4861.052 ms | 1137.746 ms | RSS 380100608 B | 2/2 completed |
| 500 | ui | 565.712 ms | 91.269 ms | 194.549 ms | 4.7 ms | 565.712 ms | heap 12207424 B | 2/2 completed |
| 5000 | ui | 4586.009 ms | 58.904 ms | 3590.434 ms | 46.4 ms | 4586.009 ms | heap 47257656 B | 2/2 completed |
| 50000 | ui | — | — | — | — | — | — | timeout |

## Próba negatywna

UI 50 000: `status: timeout`, `failedStep: open`, `lastCompletedStep: null`. Komunikat: `locator.waitFor: Timeout 25000ms exceeded` na „Renderer ready.”. Ten przebieg nie wchodzi do p95 ukończonych kroków (`steps.*.n = 0`). `cellStatus: failed`.

Test agregatora: `packages/renderer/src/scaleMatrix.test.ts` (2 testy, w tym wykluczenie timeoutu z p95).

## Ograniczenia

- UI nie ma RSS procesu przeglądarki (jest sterta JS z CDP). CLI nie ma sterty V8 (`heapUsedBytes: null`).
- p95 przy n=2 jest górnym z dwóch próbek (definicja `ceil(p*n)-1`).
- Maszyna współdzielona; czasy nie są budżetem innego sprzętu.
- Select CLI to parse JSON w procesie Node, nie osobny proces.
