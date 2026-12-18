# M1-04 — projekcja prostokątów, native i WASM

Zakres tego dowodu: jeden syntetyczny dokument prostokątów, ten sam silnik Rust (`lh-adapter`) w procesie natywnym i w `lh_adapter.wasm` (Node oraz Chromium przez produkcyjny bundle Vite publicznego API `@layouthero/renderer`). TypeScript nie liczy layoutu.

## Kryterium

- Geometria: dla każdego stabilnego id dokumentu `|Δx|`, `|Δy|`, `|Δwidth|`, `|Δheight|` ≤ **0,5 CSS px** między oczekiwanym opisem, natywnym headless i oboma hostami WASM.
- Piksele: prosty RGBA8 sRGB (nie premnożony), powierzchnia 160×120 CSS px, `devicePixelRatio` 1, bez antyaliasingu. Pokrycie piksela to przedział półotwarty `[trunc(x), trunc(x+width))` × `[trunc(y), trunc(y+height))`. Maksymalna różnica kanału między hostami = **0**.
- PNG: ta sama enkoderowa ścieżka Rusta. Identyczne bajty są oczekiwane; różnica kontenera przy identycznych pikselach nie jest porażką wizualną. W tym przebiegu bajty PNG są identyczne (826 B).

Id w scenie są id dokumentu. Projekcja nie tworzy id silnika i nie zmienia rewizji (zostaje `7`).

## Architektura hosta TS (`@layouthero/renderer`)

- `packages/renderer/src/wasmHost.ts` (`instantiateRustWasmHost`): czysty moduł ESM bez zależności Node (`Buffer`, `node:*`, `zlib`) i bez globalnego skryptu `globalThis.LayoutHeroAbi`.
- `packages/renderer/src/session.ts` (`openRustRenderer`): domyślnie używa `instantiateRustWasmHost` oraz przeglądarkowego dekodera base64 (`atob` z czystym fallbackiem JS). Waliduje niefinitywne wymiary viewportu przed wywołaniem WASM i sprawdza niemutowalność przekazanego `Document`.
- `packages/renderer/tsconfig.browser.json`: osobna weryfikacja typecheck (`types: []`, `erasableSyntaxOnly: true`, `lib: ["ES2023", "DOM"]`) dla publicznego wejścia pakietu.
- Dawna eksperymentalna warstwa prototypowa w TS (`layout.ts`, `displayList.ts`, `hitTest.ts`, `png.ts` z `node:zlib`) została usunięta, ponieważ pakiet jest `private`, nie ma w repo konsumentów tamtych symboli, a M1-04 zakazuje liczenia layoutu w TS. Zachowania z 11 dawnych testów prototypu (`fill`, `row`, `column`, deterministyczny `layoutContentHash` i jego zmiana przy zmianie geometrii, `hitTest` poza/wewnątrz/topmost/ukryty, nagłówek/chunki PNG oraz ścieżki błędów) są pokryte na rzeczywistym `openRustRenderer` + `lh_adapter.wasm` w `packages/renderer/src/renderer.test.ts`.

## Fixture

`benchmarks/native/adapter/fixtures/m1-04-rects.json`

| id | rodzaj | box CSS px | malowany |
|---|---|---|---|
| canvas | frame, kolumna, padding 10, gap 8 | 0,0 160×120 | tak, `(240,240,240,255)` |
| card | rect | 10,10 80×40 | tak, `(20,80,160,255)` |
| badge | rect, locked | 10,58 24×16 | tak, `(220,40,40,255)` |
| orbit | ellipse | 10,82 20×20 | nie, `UNSUPPORTED_NODE_KIND` |
| turned | rect, obrót 15° | 10,110 30×10 | nie, `UNSUPPORTED_ROTATION` |
| ghost | rect, ukryty | 140,4 8×8 | nie, `NOT_PAINTED_HIDDEN` |

Środek elipsy, obróconego prostokąta i ukrytego węzła zostaje kolorem `canvas`. Hit-test zwraca id kanoniczne namalowanego węzła (`card` w `(50,30)`, `canvas` pod niemalowanym węzłem).

## Kroki reprodukcji

Z katalogu repozytorium, przy zainstalowanym `wasm32-unknown-unknown`:

```bash
cargo test --locked -p lh-adapter --offline --lib
cargo build --locked --release -p lh-adapter --offline
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline
pnpm --filter @layouthero/renderer run lint
M1_04_PARITY=1 pnpm --filter @layouthero/renderer test
```

Bez `M1_04_PARITY=1` testy WASM/parytetu startują wtedy, gdy istnieją `target/release/lh-adapter` i `target/wasm32-unknown-unknown/release/lh_adapter.wasm` (inaczej są pomijane). Testy kontraktu tolerancji 0,5 px oraz kontraktu browser-safe hosta (`renderer.test.ts`) uruchamiają się zawsze.

Test przeglądarkowy (`src/parity.test.ts`) buduje produkcyjny bundle Vite (`mode: "production"`, `minify: true`) importujący bezpośrednio `openRustRenderer` z `@layouthero/renderer` oraz `fromJson` z `@layouthero/core`, serwuje go wraz z `lh_adapter.wasm` przez lokalny serwer HTTP (`127.0.0.1`), weryfikuje brak `LayoutHeroAbi` i `Buffer` w bundlu oraz w runtime Chromium i wykonuje `openRustRenderer(wasmBytes)` -> `project` -> `hitTest` -> obsługę błędnego viewportu -> `dispose`.

Chromium pochodzi z cache Playwright (`~/.cache/ms-playwright`), pakiet `playwright` z cache npx, a bundler `vite` z lokalnego `node_modules`. Nie dodano zależności npm. Lock pnpm bez zmian.

## Pomiar 2026-12-17

Host: Linux, rustc 1.100.1, Node v22.23.5, pnpm 9.15.0, Chromium 160.0.8195.19, Vite 8.4.4. Sandbox Chromium nie był potrzebny (`sandboxFallback: null`).

| Miara | Wynik |
|---|---|
| Testy Rusta `lh-adapter` (`--lib`) | 12 zaliczonych |
| Typecheck `@layouthero/renderer` (`tsconfig.json` + `tsconfig.browser.json`) | zaliczony |
| Vitest `@layouthero/renderer` | 13 zaliczonych (11 w `src/renderer.test.ts`, 2 w `src/parity.test.ts`) |
| Produkcyjny bundle przeglądarkowy (`browserBundleBytes`) | 19 958 B |
| `maxAbsGeometryDeltaCssPx` | 0 |
| `maxAbsChannelDelta` | 0 |
| PNG native / node wasm / browser | identyczne, 826 B |
| Hash layoutu | `18033280627110276909` |
| Czas procesu CLI w teście (`nativeMs`) | 5,006 ms |
| Node WASM (`wasmNodeMs`) | 16,541 ms |
| Chromium (`browserMs`, po fetch `/lh_adapter.wasm` i pełnym flow `openRustRenderer`) | 505,870 ms |
| `dispose` | kolejny `project`, `projectWire` i `hitTest` w Node i w Chromium rzuca błąd sesji; podwójne `dispose` jest no-op |

Szczegóły liczbowe: [parity.json](parity.json). Obraz: [native.png](native.png).

## Poza tym zakresem

- Elipsa, tekst, obraz, instancja, obrót, asset, referencja komponentu i niepuste overrides nie są rysowane; emitowana jest jawna diagnostyka (`UNSUPPORTED_NODE_KIND`, `UNSUPPORTED_ROTATION`, `UNSUPPORTED_ASSET`, `UNSUPPORTED_COMPONENT_REF`, `UNSUPPORTED_OVERRIDES`).
- Tokeny i definicje komponentów nie są rozwiązywane (`UNSUPPORTED_TOKENS`, `UNSUPPORTED_COMPONENTS`; farba literalna zostaje).
- Nieznane pole węzła (np. `cornerRadius`) lub dokumentu blokuje malowanie (`UNSUPPORTED_FIELD`).
- Ułamkowy, niedodatni, niefinitywny lub większy niż 4096 CSS px viewport jest odrzucany. Jeśli `project` rzuci błąd po stronie WASM, poprzednia aktywna scena w sesji WASM jest zwalniana (`hitTest` rzuca błąd sesji), ale sama sesja `RustRenderer` pozostaje otwarta i kolejne poprawne `project` działa.
- Brak DPR innego niż 1, GPU, wgpu ani Vello na tej ścieżce.
- Hit-test istniejącego rasteryzera domyka krawędź pudełka (`<=`), a wypełnienie pikseli jest półotwarte. Porównanie hostów używa środków prostokątów.
- `render_document` ze spiku N0 nadal rysuje tekst jako zastępcze quady. Parytet M1-04 idzie przez `ProjectionSession`, nie przez tę ścieżkę.
- Moduł WASM ciągnie nieużywane importy `wasm-bindgen` z celu `wasm32` skrzynki `lh-core` (`getrandom`/`uuid`). Host `wasmHost.ts` podaje puste stuby. Ta ścieżka nie woła generatora id.
- `Cargo.lock` dostał krawędź `serde_json` przy `lh-adapter` (wersja już zpinowana w workspace) oraz krawędź `lh-commands` przy `lh-cli`, bo równoległy manifest CLI już ją deklaruje. Wersje crate nie były podbijane. Lock pnpm bez zmian.
