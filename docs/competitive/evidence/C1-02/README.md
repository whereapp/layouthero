# C1-02 / M1-08 — Dowody precyzyjnego płótna, wejścia i dostępności (K07 / K10)

**Zakres z [`docs/competitive/backlog.json`](../../backlog.json):** `C1-02` (zadanie nadrzędne `M1-08`, metryki `K07`, `K10`) — własny hit-test (`topmostSelectable`), zoom/pan/select/drag (przeciąganie węzłów, uchwyty zmiany rozmiaru, zaznaczanie obszarem), przyciąganie magnetyczne (`snap`), fokus klawiaturowy, **syntetyczne** zdarzenia `wheel` dla trackpada oraz brak nieaktualnych granic (`stale bounds`) przy szerokościach `320`, `390`, `768` i `1440`.

## Wprowadzone poprawki w `apps/web/src/canvas`

1. **Przeciąganie (drag-to-move), uchwyty rozmiaru (resize handles), zaznaczanie obszarem (marquee) i `snap`:**
   - Nowy moduł [`apps/web/src/canvas/snap.ts`](../../../../apps/web/src/canvas/snap.ts): deterministyczne przyciąganie magnetyczne krawędzi i środków w progu ekranowym `6 CSS px` (`6 / zoom` w jednostkach świata), z priorytetem minimalnej delty i krawędzi przed środkiem, obliczane bezstanowo względem surowego kandydata (brak akumulacji drgań/jittera).
   - W [`apps/web/src/canvas/CanvasViewport.tsx`](../../../../apps/web/src/canvas/CanvasViewport.tsx):
     - Przeciąganie w trybie `Select (V)` z progiem `3 px` (aby kliknięcie nie wywoływało przypadkowego ruchu), podglądem na żywo i prowadnicami przyciągania (`.lh-canvas-guide`), zatwierdzane **jedną** transakcją `UpdateNode` przy `pointerUp`; `Escape`, `blur` i `pointerCancel` anulują podgląd bez mutacji.
     - Przeciąganie uchwytów (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) z zachowaniem proporcji przy `Shift` i przyciąganiem aktywnej krawędzi.
     - Przeciąganie po pustym płótnie zaznacza odblokowane, widoczne warstwy (`marqueeSelectable` w [`selection.ts`](../../../../apps/web/src/canvas/selection.ts)).
     - Przełącznik `Snap: On` / `Snap: Off` na pasku narzędzi oraz tymczasowe wyłączenie przytrzymaniem `Alt`.
     - Dla węzłów potomnych w układach automatycznych (`row`/`column`) jawny komunikat zamiast pozornej mutacji współrzędnych; przeliczanie współrzędnych lokalnych rodzica przez `worldToLocalRect`.
2. **Eliminacja nieaktualnych granic (`no stale bounds`):**
   - `sceneState` w `CanvasViewport.tsx` przechowuje parę `(scene, wire, pageId)`, a `activeScene` jest udostępniane wyłącznie dla bieżącej serializacji dokumentu i bieżącej strony; projekcja `projectShapes` oraz rysowanie na `<canvas>` wykonują się synchronicznie w `useLayoutEffect`.
   - `viewSize` jest odświeżane w `useLayoutEffect` przez `ResizeObserver` i `window.resize`, a akcje zoom/fit odczytują bieżący `getBoundingClientRect()` płótna (`getLiveViewSize`).
   - `boundsForPage` w `selection.ts` preferuje widoczne węzły źródłowe, gdy takie istnieją.
3. **Trackpad (`wheel`) i izolacja skrótów klawiaturowych / fokus (K10):**
   - Naprawiono obsługę `ctrlKey`/`metaKey` + `wheel` dla `deltaY === 0` (brak niechcianego pomniejszania; teraz `no-op`), dodano płynne skalowanie wykładnicze `Math.exp(-clampedDy * 0.0025)` zakotwiczone w pozycji kursora oraz obsługę `Shift+wheel` dla przewijania poziomego.
   - Zatrzymywanie propagacji (`stopPropagation`) klawiszy obsługiwanych bezpośrednio przez `CanvasViewport` (`+`, `-`, `Delete`, `Backspace`, `Escape`, skróty narzędzi) zapobiega podwójnemu wykonaniu przez globalny nasłuch `EditorChrome`.
   - W [`InspectorPanel.tsx`](../../../../apps/web/src/canvas/InspectorPanel.tsx) zastąpiono stałe atrybuty `id` prefiksami z `React.useId()`, eliminując duplikaty `id` przy otwartym mobilnym `Drawerze` Inspektora, oraz zwiększono strefę dotykową etykiet checkboxów w [`canvas.css`](../../../../apps/web/src/canvas/canvas.css).
   - W [`LayerTree.tsx`](../../../../apps/web/src/canvas/LayerTree.tsx) zsynchronizowano `activeIndex` / `aria-activedescendant` z pojedynczym zaznaczeniem z płótna.

## Artefakty dowodowe w `docs/competitive/evidence/C1-02/`

- [`verify-c1-02.mjs`](verify-c1-02.mjs) — powtarzalny skrypt weryfikacji w rzeczywistym Chromium z osobnym katalogiem buildu w `os.tmpdir()` (nie nadpisuje `apps/web/dist`).
- [`k07-measurements.json`](k07-measurements.json) — pomiary K07 przy `320`, `390`, `768`, `1440`, dynamiczny resize oraz benchmark 500 węzłów w Chromium.
- [`k10-audit.json`](k10-audit.json) — audyt K10 (strukturalny DOM + realny `Tab` focus / `:focus-visible` + fokus `Drawer` i powrót po `Escape`).
- [`interaction-trace.json`](interaction-trace.json) — ślad interakcji z wyraźnym oznaczeniem syntetycznych zdarzeń koła/trackpada jako `synthetic-wheel`.
- Zrzuty ekranu z produkcyjnego bundla aplikacji przy 4 szerokościach: [`design-320.png`](design-320.png), [`design-390.png`](design-390.png), [`design-768.png`](design-768.png), [`design-1440.png`](design-1440.png).

## Wyniki pomiarów rzeczywistych

- **Środowisko:** Chromium `160.0.8195.19`, `lh_adapter.wasm` (`6 048 121 B`).
- **K07 (płótno i viewport przy `320 / 390 / 768 / 1440`):**
  - `coldReadyMs`: `724.82 ms` (`320`), `687.20 ms` (`390`), `677.62 ms` (`768`), `697.39 ms` (`1440`).
  - `dragCommitMs` + rAF podczas przeciągania: `194.97 ms` / rAF p95 `16.70 ms` (`320`), `180.36 ms` / p95 `16.80 ms` (`390`), `178.92 ms` / p95 `16.80 ms` (`768`), `167.75 ms` / p95 `16.80 ms` (`1440`).
  - `horizontalOverflowPx = 0` na wszystkich 4 szerokościach (zarówno w stanie statycznym, jak i przy dynamicznym resize `1440 -> 768 -> 390 -> 320` z natychmiastową aktualizacją `data-view-size`).
  - Wszystkie próby hit-testu na `m1-04-rects.json` (karta, zablokowany `Badge`, narożnik vs wnętrze elipsy `Orbit`) oraz `c1-04-text-shapes.json` (w tym granica `259,183` vs `260,183` przy `1440` i narożnik elipsy `72,12` vs `88,24`) przeszły w 100%.
  - **Benchmark 500 węzłów w Chromium (`840×520`, `projectShapes` + `putImageData` + `hitTest` + `topmostSelectable` + `snapMoveRect`):**
    - `projectShapes` (WASM + serializacja JSON + rasteryzacja RGBA + base64): mediana `50.45 ms`, p95 `53.90 ms`.
    - `canvasDraw` (`createImageData` + `putImageData`): mediana `1.10 ms`, p95 `1.30 ms` (poniżej budżetu `<= 12 ms`).
    - `renderer.hitTest` (WASM, 100 sond): p95 `0.10 ms`; własny `topmostSelectable` (100 sond): p95 `0.30 ms`, `parityMismatches: 0`.
    - `snapMoveRect` (500 celów, 100 sond): p95 `0.50 ms`.
- **K10 (dostępność i fokus klawiaturowy):**
  - `duplicateIds = []`, `missingNamesCount = 0`, `horizontalOverflowPx = 0` na wszystkich 4 szerokościach.
  - Realna nawigacja klawiszem `Tab` doprowadza fokus na `div[role="application"][aria-label="Design canvas"]` z aktywnym `:focus-visible` (`box-shadow: rgb(88, 73, 213) 0px 0px 0px 2px inset`).
  - Mobilne panele `Drawer` (`Layers` / `Inspector` przy `320/390/768`) przenoszą fokus do dialogu, obsługują wybór klawiaturą i przywracają fokus do przycisku wywołującego po `Escape`.

## Luki i ograniczenia (raportowane uczciwie)

1. **Zdarzenia trackpada w Chromium headless są syntetyczne (`synthetic-wheel`):** w środowisku testowym bez fizycznego gładzika zdarzenia generowane są przez `page.mouse.wheel(...)` oraz syntetyczny `new WheelEvent("wheel", { ctrlKey: true, deltaY })`. Nie weryfikowano gestów `gesturestart`/`gesturechange` na fizycznym sprzęcie macOS Safari.
2. **Brak `axe-core` w zależnościach repozytorium:** audyt K10 wykonano własnym inspektorem DOM + testem klawiatury w Chromium wg reguł WCAG 2.2 AA zamiast pełnego silnika `axe-core`.
3. **Cel dotykowy poza zakresem edycji `canvas`/`Design.tsx`:** link `<a aria-label="LayoutHero home">` w `Header.tsx` ma wysokość `21 px` (`< 24 px` wg WCAG 2.2 2.5.8).
4. **Koszt rundy JS↔WASM przy 500 węzłach:** pełne wywołanie `projectShapes` (z serializacją JSON i kodowaniem base64 pikseli) osiąga p95 `53.90 ms` w przeglądarce — próg `<= 2.5 ms` z K07 dotyczy natywnego przebiegu samego layoutu w Rust, nie pełnej projekcji z rasteryzacją przez granicę WASM.
5. **5k / 50k stress w przeglądarce:** testy wielkoskalowe `5k`/`50k` nie były uruchamiane w tym zadaniu dla warstwy UI `apps/web` (istnieją osobne testy natywne w `C0-03`).

## Odtworzenie

```sh
pnpm --filter web run lint
pnpm --filter web test
node docs/competitive/evidence/C1-02/verify-c1-02.mjs
```
