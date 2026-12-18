# C1-04 — Dowody wierności tekstu/kształtów oraz parity native/WASM

**Zakres z [`docs/competitive/backlog.json`](../../backlog.json):** `C1-04` (zadania nadrzędne `M1-04`, `M1-09`, metryki `K07`, `K10`) — kształty referencyjne i tekst, IME/RTL/polskie znaki, clipping półotwarty oraz dziedziczony przez `frame`, przypięte licencjonowane czcionki OFL i diagnostyki (`FONT_FALLBACK`, `MISSING_GLYPH`), zgodność geometrii CPU/WASM oraz identyczność pikseli RGBA/PNG.

> **Uwaga dot. granic tego przebiegu:** zgodnie ze zleceniem nie modyfikowano kodu UI (`apps/web`, gdzie równolegle trwają prace `M1-10`). Wszystkie zmiany silnika wdrożono w warstwie Rust (`lh-render`, `lh-text`, `lh-layout`, `lh-adapter`) oraz w testach `packages/renderer`, a dowody wygenerowano z rzeczywistych artefaktów `target/release/lh-adapter` i `target/wasm32-unknown-unknown/release/lh_adapter.wasm`.

## Artefakty dowodowe

- **Fixture i kontrakt oczekiwań:**
  - [`benchmarks/native/adapter/fixtures/c1-04-text-shapes.json`](../../../../benchmarks/native/adapter/fixtures/c1-04-text-shapes.json) (`360×240`, `revision: 1`, profil `shapes`)
  - [`benchmarks/native/adapter/fixtures/c1-04-text-shapes.expected.json`](../../../../benchmarks/native/adapter/fixtures/c1-04-text-shapes.expected.json)
  - Istniejący fixture [`benchmarks/native/adapter/fixtures/m1-09-text.json`](../../../../benchmarks/native/adapter/fixtures/m1-09-text.json)
- **Testy funkcjonalne i parity:**
  - [`packages/renderer/src/renderer.test.ts`](../../../../packages/renderer/src/renderer.test.ts) (`14` testów, w tym clipping półotwarty, dziedziczone przycinanie `frame` przez `group`, hit-test, OFL fallback hebrajski/arabski, mieszane RTL Bidi, zawijanie słów, diagnostyka `MISSING_GLYPH`)
  - [`packages/renderer/src/parity.test.ts`](../../../../packages/renderer/src/parity.test.ts) (`6` testów, w tym `M1-04`, `M1-09`, `C1-04` oraz rozszerzony przypadek `C1-04` dla arabskiego/hebrajskiego, mieszanego RTL Bidi, zawijania, brakujących glifów i zagnieżdżonego clippingu `frame -> group -> rect`)
- **Zebrane dowody w `docs/competitive/evidence/C1-04/`:**
  - [`wire.json`](wire.json) — wejściowy dokument kanoniczny
  - [`native.png`](native.png), [`node-wasm.png`](node-wasm.png), [`browser.png`](browser.png) — zrzuty z native CLI, Node WASM i produkcyjnego bundla Vite w Chromium
  - [`native.rgba`](native.rgba), [`native-scene.json`](native-scene.json) — surowy bufor RGBA i scena z native CLI
  - [`parity.json`](parity.json) — wyniki parity native / Node WASM / Browser WASM oraz obserwacje C1-04
  - [`diff.json`](diff.json) — porównanie bajtowe i skróty SHA-256 PNG między trzema środowiskami
  - [`text-fixtures-summary.json`](text-fixtures-summary.json) — weryfikacja SHA-256 i tabel `cmap` przypiętych czcionek OFL-1.1 oraz surowe sondy NFC/NFD, RTL/Bidi, `MISSING_GLYPH` i zawijania
  - [`verify-c1-04.py`](verify-c1-04.py) — powtarzalny skrypt weryfikujący czcionki i sondy tekstowe

## Podsumowanie wyników rzeczywistych

### 1. Parity native / Node WASM / Browser WASM (tekst, kształty, clipping, Bidi)

| Przypadek | Środowiska | `layoutContentHash` | `maxAbsGeometryDeltaCssPx` | `maxAbsChannelDelta` | `PNG` / `RGBA` identyczne co do bajtu |
|---|---|---|---:|---:|---|
| `m1-04-rects.json` (`160×120`) | `lh-adapter` (native), Node WASM, Chromium `160.0.8195.19` WASM | identyczny | `0` | `0` | `true` |
| `m1-09-ellipse.json` (`160×120`) | `lh-adapter` (native), Node WASM, Chromium `160.0.8195.19` WASM | identyczny | `0` | `0` | `true` |
| `m1-09-text.json` (`96×64`) | `lh-adapter` (native), Node WASM, Chromium `160.0.8195.19` WASM | identyczny | `0` | `0` | `true` |
| `c1-04-text-shapes.json` (`360×240`) | `lh-adapter` (native), Node WASM, Chromium `160.0.8195.19` WASM (bundle Vite `20911 B`) | `10853104946857784726` | `0` | `0` | `true` (`7328 B`, SHA-256 `5e5125bf232914fc1f9d4ab37aeb91c1b8b6dca09411224b674abe0b885fef16`) |
| Rozszerzony C1-04 (`320×220`: arabski, hebrajski mieszany, `RLM`, wrap, `MISSING_GLYPH`, `frame -> group -> rect`) | `lh-adapter` (native), Node WASM, Chromium `160.0.8195.19` WASM | identyczny | `0` | `0` | `true` |

Czasy przebiegu `c1-04-text-shapes.json` zapisane w [`parity.json`](parity.json): native `43.259 ms`, Node WASM `86.463 ms`, przeglądarka Chromium `2280.473 ms` (z kompilacją bundla Vite i uruchomieniem Chromium; bez `LayoutHeroAbi` i bez `Buffer` w bundlu). Wszystkie punkty hit-testu z `c1-04-text-shapes.expected.json` (`18` punktów) oraz rozszerzonego testu C1-04 są w 100% zgodne we wszystkich trzech środowiskach.

### 2. Naprawiony clipping półotwarty tekstu i dziedziczone przycinanie kontenerów

- **Clipping półotwarty konturów (`lh_render::Rasterizer::fill_contours`):** usunięto błąd `+1` poza granicę `clip_rect()`. Dla `clip_text` (`"MMMMMM"`, `font_size: 24`, pudełko `(12, 152, 24×18)`, czyli `x ∈ [12, 36)`, `y ∈ [152, 170)`) zliczono:
  - `clipTextInsideInkPixels: 109`
  - `clipTextBoundary1pxBleedPixels: 0` (wcześniej `22`)
  - `clipTextGrossOverflowInkPixels: 0`
- **Dziedziczony clipping w zdefiniowanym kontrakcie i zgodność `hit_test`:**
  - Kontrakt bez zmian schematu dokumentu: węzły `NodeKind::Frame` przycinają swoich potomków do własnego pudełka po layoutcie (przeciętego z przycinaniem przodków, nawet gdy sama ramka ma `paint: "none"`). Węzły `NodeKind::Group` nie wprowadzają własnego przycinania, ale dziedziczą przycinanie przodków `Frame`. Węzły `NodeKind::Text` przycinają tusz glifów do przecięcia odziedziczonego przycinania z własnym pudełkiem.
  - `lh_render::hit_test` egzekwuje półotwarty warunek zarówno dla prostokąta `clip`, jak i dla własnego pudełka `Rect`/`Text`/`GlyphInk` (`px >= tx && px < tx + tw && py >= ty && py < ty + th`).
  - Dla `clip_parent` `(220, 152, 40×32)` i wystającego dziecka `clip_child_rect` `(240, 168, 40×32)`: punkt `(259, 183)` ma kolor `[210, 50, 50, 255]` i `hitTest` zwraca `"clip_child_rect"`, natomiast `(260, 183)` i `(265, 185)` mają kolor tła `[240, 240, 240, 255]` i `hitTest` zwraca `"canvas"`.
  - W `lh_layout::LayoutEngine::resolve` naprawiono propagację `(x, y)` rodzica przy zagnieżdżeniu 3+ poziomów (np. `canvas -> outer_frame -> inner_group -> clipped_rect`).

### 3. Polskie znaki (NFC oraz NFD / znaki łączące)

- Tabela `cmap` pliku [`benchmarks/native/text/fonts/Inter-Regular.ttf`](../../../../benchmarks/native/text/fonts/Inter-Regular.ttf) pokrywa wszystkie 18 polskich znaków diakrytyzowanych i znaki łączące `U+0328`, `U+0301`, `U+0307`.
- W `c1-04-text-shapes.json` `pl_nfc` wygenerował `814` px tuszu, `pl_nfd` `272` px, a w sondzie [`text-fixtures-summary.json`](text-fixtures-summary.json) `"ąćęńóśźż"` (NFC) i `"a\u0328c\u0301e\u0328n\u0301o\u0301s\u0301z\u0301z\u0307"` (NFD) pozostają **identyczne co do bajtu w RGBA** (`diffPixelCount: 0`).

### 4. Przypięte czcionki OFL-1.1, fallback hebrajski/arabski i jawne diagnostyki

Zweryfikowano pochodzenie, tablice `name`/`cmap` i sumy SHA-256 trzech przypiętych czcionek na licencji `OFL-1.1`:

| Id w rejestrze | Plik czcionki | Licencja i notice | SHA-256 | Zakres |
|---|---|---|---|---|
| `inter-regular-4.0` | [`benchmarks/native/text/fonts/Inter-Regular.ttf`](../../../../benchmarks/native/text/fonts/Inter-Regular.ttf) | `OFL-1.1` ([`OFL.txt`](../../../../benchmarks/native/text/fonts/OFL.txt)) | `64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123` | Główna czcionka (Latin, polski NFC/NFD, cyfry) |
| `noto-sans-hebrew-3.001` | [`benchmarks/native/text/fonts/NotoSansHebrew-Regular.ttf`](../../../../benchmarks/native/text/fonts/NotoSansHebrew-Regular.ttf) | `OFL-1.1` ([`NotoSansHebrew-OFL.txt`](../../../../benchmarks/native/text/fonts/NotoSansHebrew-OFL.txt)) | `cdefaf8efd47045f6820928eba84db5bed7557539328952b5f828315485e02ee` | Przypięty fallback hebrajski (Noto Project Authors v3.001) |
| `amiri-regular-1.001` | [`benchmarks/native/text/fonts/Amiri-Regular.ttf`](../../../../benchmarks/native/text/fonts/Amiri-Regular.ttf) | `OFL-1.1` ([`Amiri-OFL.txt`](../../../../benchmarks/native/text/fonts/Amiri-OFL.txt)) | `72b2702e947f423f5e553224d4bb6f5e32bfbda230a42cad2830b052de24245f` | Przypięty fallback arabski (Amiri Project Authors v1.001) |

- **Brak cichego fallbacku i brak cichego `.notdef`:**
  - Nieznany `font_id` (np. `"roboto-regular"`) -> `painted: false`, `UNSUPPORTED_FONT`.
  - Użycie przypiętego fallbacku OFL (np. `"שלום"` -> `noto-sans-hebrew-3.001`, `"مرحبا"` -> `amiri-regular-1.001`) -> renderuje rzeczywiste glify (`rtl_hebrew`: `164` px w `[69, 12, 110, 26]`; `rtl_arabic`: `92` px w `[94, 13, 130, 33]`), `painted: true`, jawna diagnostyka `FONT_FALLBACK`.
  - Znaki niepokryte przez żadną przypiętą czcionkę (np. `"Hi \u2603 漢字"` w `missingGlyphProbe`) -> `painted: true`, jawna diagnostyka `MISSING_GLYPH` z liczbą, kodami (`U+2603, U+5B57, U+6F22`) i skryptami; znaki białe oraz sterujące Bidi (`U+200F`, `U+202B`, `U+202C`, `U+202E`, itp.) nie wywołują `MISSING_GLYPH`.

### 5. Mieszane RTL Bidi oraz zawijanie wierszy

- `lh_text` wykorzystuje pełny podział na akapity (UAX #9 P1–P3), zachłanne łamanie wierszy na granicach słów wewnątrz biegów Bidi, wizualną kolejność biegów w linii (`BidiParagraph::line_runs`, reguły L1 + L2), dzielenie biegów według przypiętej czcionki z zachowaniem kontekstu łączenia arabskiego (`BidiParagraph::shape_run`) oraz wyrównanie do prawej krawędzi pudełka dla akapitów o kierunku bazowym RTL.
- Wyniki sond z [`text-fixtures-summary.json`](text-fixtures-summary.json):
  - `rtl_rlm_12_abc_34` (`"\u200F12 abc 34"`): `rlmMatchesLtrByteIdentical: false`, `inkBbox: [70, 12, 138, 25]` (przestawione wizualnie i wyrównane do prawej).
  - `rtl_rle_12_abc_34` (`"\u202B12 abc 34\u202C"`): `rleMatchesLtrByteIdentical: false`, `inkBbox: [9, 12, 88, 25]` (`289` px vs `295` px dla LTR — zgodnie z UAX #9 P2/P3 akapit bez silnego znaku `R`/`AL` przed `a` ma kierunek bazowy LTR, ale osadzenie `RLE` przestawia biegi wewnątrz na poziom 1/2).
  - `rtl_hebrew_12_abc_34` (`"שלום 12 abc 34"`): `inkPixels: 436`, `inkBbox: [45, 12, 170, 25]`, `FONT_FALLBACK`.
  - `rtl_arabic_12_abc_34` (`"مرحبا 12 abc 34"`): `inkPixels: 356`, `inkBbox: [50, 12, 170, 30]`, `FONT_FALLBACK`.
  - `narrowWrapCheck` (`"AAAA BBBB"`, `tw=50`): `inkBbox: [5, 8, 53, 42]` (zawinięte do 2 wierszy w granicach szerokości).
  - `rtlNarrowWrapCheck` (`"שלום עולם"`, `tw=55`): `inkBbox: [20, 8, 57, 43]` (zawinięte do 2 wierszy RTL wyrównanych do prawej).

---

## Pozostałe luki / zakres poza zmianą

1. **IME po stronie UI (`apps/web`):** poza zakresem `C1-04` ze względu na równoległe prace `M1-10`; silnik tekstowy obsługuje gotowe ciągi UTF-8 w postaci NFC i NFD identycznie co do bajtu.
2. **Brak jawnego pola `direction` / `text_align` / `clip_content` w schemacie `Node`/`TextBody`:** kierunek akapitu wynika automatycznie z UAX #9 (reguły P2/P3), a przycinanie zawartości wynika z rodzaju węzła (`frame` przycina dzieci, `group` dziedziczy przycinanie przodków bez własnego przycinania) — zachowano pełną wsteczną zgodność ze schematem v1 w `packages/core` i `apps/web`.
3. **Łamanie pojedynczych słów szerszych niż pudełko oraz skrypty spoza zestawu OFL:** pojedyncze niepodzielne słowo szersze niż pudełko (jak `"MMMMMM"` w `clip_text`) nie jest łamane w środku słowa, lecz przycinane półotwarcie do pudełka; skrypty spoza przypiętych czcionek (`Inter`, `Noto Sans Hebrew`, `Amiri` — np. CJK/Devanagari/Emoji) rysują `.notdef` z jawną diagnostyką `MISSING_GLYPH`.

---

## Odtworzenie

Z katalogu głównego repozytorium `layouthero`:

```sh
cargo build --locked --release -p lh-adapter
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown
cargo test -p lh-core -p lh-text -p lh-render -p lh-layout -p lh-commands -p lh-adapter
pnpm --filter @layouthero/renderer test
python3 docs/competitive/evidence/C1-04/verify-c1-04.py
```
