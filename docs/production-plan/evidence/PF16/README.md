# PF16 — Wycieki zasobów

Karta: [PF16](../../v4/PF.md#pf16) · M5-04 · P0 · Alfa · wymaga PF15.

- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, 23403 MiB
- Chromium 160.0.8195.19 headless, Node v22.23.5
- 30 cykli otwarcia i zamknięcia `<Design>` z PNG `37360dcb5af74d187fe9f76d87508519689c17fd6c67f112a4a31981f6da8576`
- Surowe migawki: [leak-chromium-report.json](leak-chromium-report.json)
- Status: uchwyty obrazu wracają do 0 i sterta nie przekracza detektora. RSS drzewa procesów Chromium rośnie i **nie mieści się** w limicie RSS z PF15 (to limit procesu CLI). Ten punkt zostaje OPEN.

## Polecenie

```sh
node --experimental-strip-types apps/web/scripts/pf16-leak-profile.mjs
```

Każdy cykl czeka na „Renderer ready.” i na `imageCache.entries > 0`, potem odmontowuje widok. `CanvasViewport` w cleanup woła `releaseAssetImages`. Po `HeapProfiler.collectGarbage` zapisywana jest sterta JS i suma `VmRSS` drzewa procesów Playwright Chromium.

## Odbiór (30 cykli)

`analyzeResourceTrend` (`leaked: false`, `leakingOwners: []`):

| | Wartość |
|---|---:|
| steadyHeapBytes (średnia ostatnich 5) | 4105513.6 |
| peakHeapBytes | 4141632 |
| heapGrowthBytes | 175233.6 |
| steadyRssBytes | 1215454412.8 |
| peakRssBytes | 1229930496 |
| rssGrowthBytes | 114093260.8 |
| imageCache.entries po zamknięciu | 0 w każdej migawce |

Porównanie z zamrożonym budżetem PF15 `k12-v1` dla tej klasy:

| | Limit PF15 | Ten pomiar | Ocena |
|---|---:|---:|---|
| steadyHeapBytes | 15133962 | 4105513.6 | poniżej limitu |
| peakRssBytes | 34603008 | 1229930496 | powyżej limitu CLI |

Limit RSS PF15 pochodzi z `lh-cli`, nie z całego Chromium. Nie traktuję 1,2 GB drzewa przeglądarki jako zaliczenia tego limitu.

## Próba negatywna

Na kopii migawek z narastającym `assetLayers.imageCache.entries` analizator zwraca `leaked: true` i właściciela `assetLayers.imageCache.entries` (`startCount` 7, `endCount` 30, `deltaPerCycle` 1, `monotonicNonDecreasing: true`). To jest sztuczny szereg nałożony na prawdziwe migawki, żeby pokazać atrybucję. Osobny test jednostkowy `packages/renderer/src/memoryLeaks.test.ts` robi to samo na czystych danych (2 testy, w tym negatywny).

## Ograniczenia

- RSS to suma `VmRSS` procesu przeglądarki i potomków, w tym zygote i GPU. Wzrost ~114 MB nie ma właściciela wśród liczonych uchwytów (cache obrazu jest 0). Nie przypisuję go do konkretnego obiektu.
- Nasłuchy okna i sesja WASM są zdejmowane w cleanup `CanvasViewport`; ten przebieg nie liczy surowych `addEventListener`.
- Brak osobnego profilu pamięci spoza headless Chromium — OPEN.
