# C1-06 / M1-12 — Bramka pierwszego przepływu pracy (M1 Evidence Report)

**Zakres z [`docs/competitive/backlog.json`](../../backlog.json) (`C1-06`, nadrzędne `M1-12` z [`docs/production-plan/BACKLOG.md`](../../../production-plan/BACKLOG.md)):**
- **Kryteria akceptacji:** wszystkie kryteria M1; rzeczywisty przepływ bez konta i bez danych makietowych (utworzenie pustego projektu, pominięcie AI, projektowanie, edycja, cofanie/ponawianie, zapis lokalny, przeładowanie i ponowne otwarcie, ścieżka klawiaturowa, eksport odzyskiwania oraz spójne renderowanie bezgłowe CLI/WASM); rejestracja metryk wydajności oraz jawnych ograniczeń.
- **Mierzone metryki:** `K07`, `K08`, `K10`, `K11`.
- **Werdykt:** **ZALICZONE technicznie (z jawnie udokumentowanymi lukami, w tym brakiem 12-osobowego badania K11 z udziałem ludzi).**

---

## 1. Zbiorcza tabela statusów M1-01..M1-12 oraz C1-01..C1-06

| Zadanie | Zakres / nazwa | Status | Główny dowód w repozytorium |
|---|---|---|---|
| `M1-01` | Monorepo i powtarzalne CI | zweryfikowane lokalnie + definicja CI | [`.github/workflows/ci.yml`](../../../../.github/workflows/ci.yml) |
| `M1-02` | Schemat v1, walidacja, fixtures | pass (`50` testów TS `core` + `32` Rust `lh-core`) | [`packages/core/src/index.test.ts`](../../../../packages/core/src/index.test.ts) |
| `M1-03` | Atomowe komendy i historia rewizji | pass (`20` testów `commands.test.ts` + `22` Rust `lh-commands`) | [`packages/core/src/commands.test.ts`](../../../../packages/core/src/commands.test.ts) |
| `M1-04` | Adapter layoutu/renderera i parity native/WASM | pass (`0` Δpx, `0` Δkanału, identyczne PNG `826 B`) | [`docs/production-plan/evidence/M1-04/README.md`](../../../production-plan/evidence/M1-04/README.md) |
| `M1-05` | Powłoka Cloud Studio i stany responsywne | pass (`1440/1280/768/390`, focus drawerów) | [`docs/production-plan/evidence/M1-05/README.md`](../../../production-plan/evidence/M1-05/README.md) |
| `M1-06` | Lokalny magazyn IndexedDB i odzyskiwanie | pass (realny Blink IDB + `BroadcastChannel`, rollback, recovery) | [`docs/production-plan/evidence/M1-06/README.md`](../../../production-plan/evidence/M1-06/README.md) |
| `M1-07` | Projekty i lokalny onboarding bez konta | pass (`project-lifecycle.cjs`) | [`docs/production-plan/evidence/M1-07/README.md`](../../../production-plan/evidence/M1-07/README.md) |
| `M1-08` | Płótno, viewport i zaznaczanie | pass (fit, zoom, hit-test, drzewo warstw z klawiatury) | [`docs/production-plan/evidence/M1-08/README.md`](../../../production-plan/evidence/M1-08/README.md) |
| `M1-09` | Elipsa, tekst, inspektor i IME | pass (WASM `projectShapes`, IME, izolacja skrótów) | [`docs/production-plan/evidence/M1-09/README.md`](../../../production-plan/evidence/M1-09/README.md) |
| `M1-10` | Historia, polecenia i skróty | pass (`Ctrl+Z`/`Ctrl+Shift+Z`, przywracanie punktów, `Ctrl+K`) | [`docs/production-plan/evidence/M1-10/README.md`](../../../production-plan/evidence/M1-10/README.md) |
| `M1-11` | SDK/CLI lokalny wycinek pionowy | pass (`init/inspect/apply --dry-run/render`, JSON, `--root`) | [`docs/production-plan/evidence/M1-11/README.md`](../../../production-plan/evidence/M1-11/README.md) |
| `M1-12` | Bramka bazowego przepływu pracy | pass (`playwright.mjs` + `vitest.headless.mts` na świeżym buildzie) | [`docs/production-plan/evidence/M1-12/README.md`](../../../production-plan/evidence/M1-12/README.md) |
| `C1-01` | Ścieżka szybkiego projektu lokalnego | pass (`K08: 3/3`, `K11: 4/4` automatycznie, świeży profil) | [`docs/competitive/evidence/C1-01/report.md`](../C1-01/report.md) |
| `C1-02` | Precyzyjne płótno i wejście | pass (`320/390/768/1440`, snap, bez stale bounds, `K07/K10`) | [`docs/competitive/evidence/C1-02/README.md`](../C1-02/README.md) |
| `C1-03` | Atomowe edycje i kanoniczna trwałość | pass (SHA-256 CLI = UI, 100 rund `SIGKILL` CLI + kill Chromium) | [`docs/competitive/evidence/C1-03/README.md`](../C1-03/README.md) |
| `C1-04` | Wierność tekstu/kształtów i parity native/WASM | pass (polskie NFC/NFD, RTL/Bidi, OFL-1.1, `0` bleed clippingu) | [`docs/competitive/evidence/C1-04/README.md`](../C1-04/README.md) |
| `C1-05` | Bezgłowa pętla lokalnych komend | pass (`lh-cli` offline bez Node/Chromium, 54 testy cargo, `REVISION_CONFLICT`/`NOT_FOUND`/`INVALID_INPUT`/`IO_FAILURE`/`LIMIT_EXCEEDED`, `runtime-graph.txt`) | [`docs/competitive/evidence/C1-05/README.md`](../C1-05/README.md), [`report.json`](../C1-05/report.json) |
| `C1-06` | **Bramka pierwszego przepływu pracy** | **pass (z jawnymi ograniczeniami)** | [`README.md`](README.md), [`manifest.json`](manifest.json), [`results.json`](results.json) |

---

## 2. Świeży przebieg E2E `C1-06` na produkcyjnym buildzie (`apps/web/dist`)

Wykonano dedykowany skrypt [`walkthrough.mjs`](walkthrough.mjs) na świeżo zbudowanym bundlu `apps/web/dist` (`lh_adapter.wasm`: `6 078 681 B`, SHA-256 `9faba9fb6340cc4a8608ad3474713cfe6f5226af7e4c832bef1075a5207d43e8`), serwowanym przez lokalny, izolowany serwer HTTP (`127.0.0.1`) ze świeżym profilem Chromium `160.0.8195.19` (`--user-data-dir` w katalogu tymczasowym):

1. **Start bez konta i bez danych makietowych (`landing-empty-no-account`):** wejście na `/` przekierowało na `/projects`; lista projektów była pusta (`initialProjectCount: 0`).
2. **Utworzenie projektu z klawiatury bez AI (`create-blank-project-keyboard`):** nawigacja wyłącznie `Tab` / `Enter` do `/projects/new`, weryfikacja komunikatu `„Nie wymaga konta ani AI”`, utworzenie projektu `„C1-06 Gate Project”` (`85 ms`) i przejście na `/p/:id/plan`.
3. **Trasa Design i gotowość WASM (`open-design-route`):** przejście do `/p/:id/design/overview` (`63 ms`, `horizontalOverflowPx: 0`), załadowanie `lh_adapter.wasm`.
4. **Utworzenie wszystkich 4 obsługiwanych prymitywów:**
   - `Frame (F)` + `Enter` -> `Frame 1` (rewizja `2`), potwierdzono `„Renderer ready.”`
   - `Prostokąt (R)` + przeciągnięcie wskaźnikiem -> `Prostokąt 1` (rewizja `3`)
   - `Elipsa (O)` + przeciągnięcie wskaźnikiem -> `Elipsa 1` (rewizja `4`)
   - `Text (T)` + `Enter` -> `Tekst 1` (rewizja `5`)
5. **Edycja w Inspektorze (`edit-in-inspector`):** zmiana szerokości `Prostokąt 1` na `175`, zmiana nazwy `Tekst 1` na `„Nagłówek Polski”`, wpisanie polskiego tekstu `„Zażółć gęślą jaźń”`, ustawienie rozmiaru `28` (rewizja `9`, `42 459` pikseli tuszu na `<canvas>`), oczekiwanie na autosave `„Zapisano lokalnie”`.
6. **Undo / Redo w aktywnej sesji (`undo-redo-active-session`):** `Ctrl+Z` przywróciło rozmiar `16` jako nową rewizję `10`; `Ctrl+Shift+Z` ponowiło rozmiar `28` jako rewizję `11` i zapisało lokalnie.
7. **Przeładowanie strony (`reload-persists-and-resets-undo`):** po `page.reload()` wszystkie 4 warstwy oraz rewizja `11` przetrwały w IndexedDB, a przycisk `„Cofnij”` był wyłączony (stos undo ograniczony do aktywnej sesji).
8. **Nawigacja klawiaturowa i paleta poleceń (`keyboard-tab-and-command-palette`):** `20` naciśnięć `Tab` przeniosło fokus na `div[aria-label="Design canvas"]` z aktywnym `:focus-visible` (`box-shadow: rgb(88, 73, 213) 0px 0px 0px 2px inset`); `Ctrl+K` otworzyło paletę poleceń, wyszukanie `„zoom”` znalazło `„Powiększ”`, a `Escape` przywróciło fokus na `Design canvas`.
9. **Powrót do `/projects` i ponowne otwarcie (`reopen-from-projects`):** otwarcie projektu z listy (`264 ms`), powrót na `Design`, weryfikacja zachowanej treści `„Zażółć gęślą jaźń”`, rozmiaru `28`, szerokości `175` oraz rewizji `11`.
10. **Eksport odzyskiwania JSON (`export-recovery-json`):** pobranie [`recovery-export.json`](recovery-export.json) (`66 ms`, `bundleType: "layouthero-recovery"`, `revision: 11`, `nodes: 4`).
11. **Zero błędów środowiska:** `consoleErrors: 0`, `pageErrors: 0`, `failedUrls: 0`, `serverMisses: 0`. Całkowity czas przebiegu: `3 636 ms`. Zrzut końcowy widoku edytora: [`walkthrough-design.png`](walkthrough-design.png).

### Parzystość renderowania bezgłowego (CLI vs WASM oraz `vitest.headless.mts`)

1. **Eksport z przebiegu `C1-06` (`1280×720`, rewizja `11`, 4 węzły):**
   - **Profil `rectangles` (`target/release/lh-cli --root ... render` vs `apps/web/dist/lh_adapter.wasm`):**
     - [`cli-render.png`](cli-render.png) (`19 570 B`) i [`wasm-render.png`](wasm-render.png) (`19 570 B`) są **identyczne co do bajtu** (SHA-256: `8ebf9e807c610bfd789c413236d99a771d7b647f1d2190ed0d91e37e05f351cd`, `layoutContentHash: 15121217407345550398`). Zgodnie z zakresem `M1-04`/`M1-11` dla elipsy i tekstu emitowane są jawne diagnostyki `UNSUPPORTED_NODE_KIND` i `UNSUPPORTED_FIELD`.
   - **Profil `shapes` (`target/release/lh-adapter project --profile shapes` vs `apps/web/dist/lh_adapter.wasm` z `profile: "shapes"`):**
     - [`native-shapes.png`](native-shapes.png) (`20 945 B`) i [`wasm-shapes.png`](wasm-shapes.png) (`20 945 B`) są **identyczne co do bajtu** (SHA-256: `5e95cdea96d9be4849a58988e8c9b51f4ce7ed5dc9318ab20701f9695864a87e`), wszystkie 4 węzły (`frame`, `rect`, `ellipse`, polski `text`) są pomalowane, `diagnostics: []`.
2. **Test `M1-12` na najnowszym buildzie (`pnpm --filter web exec vitest run --config vitest.headless.mts`):**
   - **PASS** (`1 passed`, `172 ms`) — zweryfikowano identyczność bajtową PNG między `target/release/lh-cli` a `apps/web/dist/lh_adapter.wasm` dla [`docs/production-plan/evidence/M1-12/recovery-export.json`](../../../production-plan/evidence/M1-12/recovery-export.json).

---

## 3. Weryfikacja pełnych zestawów testów automatycznych

Po wszystkich buildach uruchomiono pełne pakiety testów:
- **TypeScript (`pnpm test` + `vitest.headless.mts`):** **198 zaliczonych, 0 nieudanych**:
  - `packages/core`: `50` zaliczonych (`index.test.ts`: 30, `commands.test.ts`: 20)
  - `packages/renderer`: `20` zaliczonych (`renderer.test.ts`: 14, `parity.test.ts`: 6 — w tym testy parity `M1-04`, `M1-09`, `C1-04`)
  - `apps/web`: `127` zaliczonych (7 plików testowych)
  - `apps/web` (`vitest.headless.mts`): `1` zaliczony
- **Rust (`cargo test --locked --workspace --offline`):** **125 zaliczonych, 0 nieudanych**:
  - `lh-adapter`: 16, `lh-cli`: 32 (lib: 6, `apply`: 1, `apply_dry_run`: 8, `init_inspect`: 6, `path_security`: 6, `render`: 5), `lh-commands`: 22, `lh-core`: 32, `lh-gpu`: 1, `lh-layout`: 6, `lh-render`: 8, `lh-text`: 8.

---

## 4. Podsumowanie metryk K07, K08, K10, K11

### K07 — Wydajność layoutu natywnego (spokojny CPU) i interakcji płótna

Świeże pomiary natywne wykonane binarką `target/release/lh-bench` przy szerokości `390 px` na spokojnym CPU (`Intel Core i5-7400 @ 3.00GHz`) zapisane w [`native-perf.json`](native-perf.json) i [`native-layout.log`](native-layout.log):

| Skala (`node_count`) | Próbki | `full_warm_p95_ms` | Próg K07 (full) | `incremental_p95_ms` | Próg K07 (inc) | `affected_count` | `hash_match` | Wynik |
|---:|---:|---:|---:|---:|---:|---:|---|---|
| `500` | 100 | **`0.91 ms`** (`0.9102`) | `<= 2.5 ms` | **`0.43 ms`** (`0.4273`) | — | `481` | `true` | **PASS** |
| `5 000` | 100 | **`4.85 ms`** (`4.8506`) | `<= 30 ms` | **`5.00 ms`** (`4.9964`) | `<= 8 ms` | `4 981` | `true` | **PASS** |
| `50 000` | 50 | **`71.20 ms`** (`71.1999`) | test stress | **`72.19 ms`** (`72.1893`) | test stress | `49 981` | `true` | **PASS (stress)** |

Kontekst przeglądarkowy (`C1-02`, [`k07-measurements.json`](../C1-02/k07-measurements.json)):
- `coldReadyMs` widoku Design przy `320/390/768/1440`: `724.82 / 687.20 / 677.62 / 697.39 ms`; rAF p95 podczas przeciągania: `16.7–16.8 ms`; `0` niezgodności hit-testu WASM vs własny `topmostSelectable`.
- W `C1-02` pełne wywołanie `projectShapes` w przeglądarce dla 500 węzłów (z serializacją JSON, rasteryzacją RGBA i kodowaniem base64) wynosi `50.45 ms` (mediana) / `53.90 ms` (p95), przy koszcie rysowania na `<canvas>` `1.30 ms` p95.

### K08 — Lokalna integralność i atomowość

- **C1-01:** `3/3` (IndexedDB przeżywa przeładowanie i restart przeglądarki, poprawny eksport `layouthero-recovery`).
- **C1-03:** zgodny SHA-256 kanonicznej migawki w `lh-cli` i w IndexedDB UI (`c5b3a576...`); odrzucenie błędnych wsadów (`NODE_NOT_FOUND`), starej rewizji (`REVISION_CONFLICT`) i wyścigu dwóch zapisów (`TAB_CONFLICT` / `Konflikt kart`); **100/100 rund `SIGKILL`** na `lh-cli` oraz `SIGKILL` Chromium w trakcie transakcji IndexedDB zachowują poprzednią spójną migawkę bez uszkodzeń.
- **C1-05:** pętla lokalnego `lh-cli` offline bez Node/Chromium (`init -> preview -> apply -> inspect -> render` w ~`1.8–2.1 ms` na komendę, rewizja `3` po wyścigu dwóch zapisów) oraz 5 kodów błędów JSON (`INVALID_INPUT`, `IO_FAILURE`, `LIMIT_EXCEEDED`, `NOT_FOUND`, `REVISION_CONFLICT`) bez zmiany SHA-256 dokumentu.
- **C1-06:** pełny cykl w Chromium + eksport odzyskiwania w rewizji `11` + identyczność bajtowa renderów `lh-cli` / `lh-adapter` / `lh_adapter.wasm`.

### K10 — Dostępność, ścieżka klawiaturowa i wierność renderowania

- **Dostępność (`C1-02` + `C1-06`):** `duplicateIds: []`, `missingNamesCount: 0`, `horizontalOverflowPx: 0` przy `320/390/768/1440`; przejście `Tab` na `Design canvas` z widocznym `:focus-visible`, obsługa `Drawer` warstw/inspektora z przywracaniem fokusu po `Escape`, paleta poleceń `Ctrl+K` z przywracaniem fokusu.
- **Wierność tekstu i kształtów (`C1-04` + `C1-06`):** `maxAbsGeometryDeltaCssPx: 0`, `maxAbsChannelDelta: 0` i identyczne bajtowo PNG między natywnym CLI, Node WASM i przeglądarką; obsługa polskich znaków (NFC i NFD identyczne bajtowo w RGBA), RTL/Bidi (UAX #9 + przypięte czcionki OFL-1.1 `Inter Regular`, `Noto Sans Hebrew`, `Amiri`), clipping półotwarty bez `1 px` wycieku (`0` px) oraz jawne diagnostyki (`FONT_FALLBACK`, `UNSUPPORTED_FONT`, `MISSING_GLYPH`, `UNSUPPORTED_FIELD`).

### K11 — Lokalne wdrożenie bez konta

- **Ścieżki zautomatyzowane:** `C1-01` (`4/4` kroki z klawiatury w `4 021 ms`, w tym restart przeglądarki) oraz `C1-06` (`14/14` kroków pełnej edycji wszystkich 4 typów węzłów, undo/redo, przeładowania, ponownego otwarcia z `/projects` i eksportu odzyskiwania w `3 636 ms`).

---

## 5. Known Gaps / Ograniczenia (raportowane uczciwie)

1. **Badanie K11 z udziałem 12 użytkowników nie zostało jeszcze przeprowadzone:** kontrakt K11 zakłada obserwację grupy 12 osób (`>= 10/12` pełnych ścieżek, `>= 9/12` edycji z cofnięciem bez pomocy oraz medianę czasu z grupy). Do tej pory wykonano wyłącznie powtarzalne, zautomatyzowane przejścia E2E bez konta (`C1-01` oraz `C1-06`), co oznacza, że kryterium ludzkiej walidacji K11 pozostaje otwarte.
2. **Syntetyczne zdarzenia koła/gładzika w headless Chromium (`synthetic-wheel`):** w `C1-02` weryfikacja przewijania i powiększania trackpadem w środowisku bez fizycznego gładzika używa `page.mouse.wheel(...)` oraz syntetycznych zdarzeń `WheelEvent`; natywne gesty Safari/macOS (`gesturestart`/`gesturechange`) na sprzęcie fizycznym nie były testowane.
3. **Stos undo/redo wyłącznie w pamięci sesji (`session-local`):** w `DocumentStore` historia cofania i ponawiania nie jest utrwalana między przeładowaniem przeglądarki ani między osobnymi wywołaniami procesu `lh-cli` (`M1-10`, `M1-11`, `C1-03`, `C1-06`). Po przeładowaniu strony lub re-otwarciu projektu pozostaje najnowsza zapisana rewizja, a przycisk `Cofnij` jest zablokowany do momentu nowej edycji.
4. **Własny audyt K10 DOM/klawiatura bez `axe-core`:** w zależnościach repozytorium nie ma zainstalowanego `axe-core`, więc audyt dostępności wykonano własnym inspektorem DOM oraz testami klawiatury i fokusu w Chromium (w `C1-02` odnotowano również poza obszarem płótna link `LayoutHero home` w `Header.tsx` o wysokości `21 px < 24 px`, podniesiony następnie do `min-height: 24px` w `apps/web/src/index.css`).
5. **Koszt rundy `JS↔WASM` (`~54 ms`) vs natywny layout (`<= 2.5 ms`):** próg K07 `<= 2.5 ms` dla 500 węzłów został spełniony przez natywny silnik layoutu w Rust (`0.91 ms` p95 w `lh-bench`), natomiast pełna runda `projectShapes` przez granicę `JS↔WASM` w przeglądarce (obejmująca serializację JSON dokumentu, layout, rasteryzację RGBA i kodowanie base64) wynosi w `C1-02` `53.90 ms` p95 (`50.45 ms` mediana).
6. **Skala `5k` i `50k` zmierzona natywnie, a nie w UI przeglądarki:** benchmarki wielkoskalowe `5 000` (`4.85 ms` full / `5.00 ms` inc p95) i `50 000` (`71.20 ms` full / `72.19 ms` inc p95) wykonano natywnie w `lh-bench`, bez testowania 5k/50k węzłów w warstwie UI `apps/web` / IndexedDB / drzewa warstw DOM.

---

## 6. Odtworzenie

Z katalogu głównego repozytorium `layouthero`:

```sh
./target/release/lh-bench 500 390 100
./target/release/lh-bench 5000 390 100
./target/release/lh-bench 50000 390 50
pnpm --filter web exec vitest run --config vitest.headless.mts
node docs/competitive/evidence/C1-06/walkthrough.mjs
pnpm test
cargo test --locked --workspace --offline
```
