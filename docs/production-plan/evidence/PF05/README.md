# PF05 — Bufor obrazu (pixel buffer ownership)

Karta: [PF05](../../v4/PF.md#pf05) · M5-04 · P0 · Alfa · wymaga PF04.

## Zakres

Ścieżka interakcji zastępuje Base64 buforem pikseli. `lh_project`/`lh_raster`
zwracają metadane sceny + `rgbaPtr`/`rgbaLen` (przesunięcie w eksportowanej
pamięci WASM) zamiast `rgbaBase64`/`pngBase64`. Właścicielem bufora jest sesja
Rust (`ProjectionSession.rgba`); host nie zwalnia go i czyta przez
`RustWasmHost.readRgba`, które **zawsze** tworzy świeży widok nad bieżącym
`memory.buffer`. Ścieżka interakcji nie koduje PNG (drugie rasteryzowanie
usunięte). Legacy `lh_open` (base64 + PNG) pozostaje bez zmian dla parytetu.

TS: `session.ts` dodaje `projectFrame`/`projectFrameWire`/`rasterFrame`;
`RendererFrameScene.rgba` jest widokiem pożyczonym (ważnym do następnego
wywołania), `png` pusty. Semantyka pożyczki udokumentowana w typie.

## Odbiór

Porównanie hashu obrazu i liczby kopii przed/po dla 100 klatek
(`src/pipeline.test.ts`, „PF05 pixel buffer…”):

- Hash SHA-256 RGBA identyczny między ścieżką base64 (`project`) a buforową
  (`projectFrame`) w każdej ze 100 klatek; hash po prezentacji (`ImageData.set`)
  również identyczny.
- Liczba kopii pikseli na klatkę: base64 = 2 (dekodowanie base64 alokuje kopię
  + `ImageData.set`), bufor = 1 (widok zero-copy + `ImageData.set`).
  Suma 100 klatek: base64 200 kopii, bufor 100 kopii. `frameCopies < legacyCopies`.
- `framed.png.byteLength === 0` — brak PNG na ścieżce interakcji.

## Próba negatywna

Po wzroście pamięci WASM widok jest odświeżany przed odczytem
(`src/pipeline.test.ts`, „refreshes the pixel view after WASM memory growth”):
projekcja 64×64 → widok; potem 4096×4096 (64 MiB RGBA) wymusza wzrost pamięci;
stary widok `staleView.byteLength === 0` (odłączony), świeży widok
`second.rgba.byteLength === 4096*4096*4` i poprawny. `readRgba` nie cache’uje
widoku, więc odłączenie nie dotyczy kolejnych odczytów.

## Kroki reprodukcji i rzeczywiste wyniki

Host: jak PF04 (i5-7400, 4 rdzenie, Linux 7.0.0-48, Node v22.23.5,
rustc 1.100.1). Bazowe SHA `65236f3`.

```bash
cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline
pnpm --filter @layouthero/renderer exec vitest run src/pipeline.test.ts
```

`Test Files 1 passed (1)`, `Tests 8 passed (8)` (w tym 2 testy PF05).
Wejście: 120 widocznych prostokątów, 320×240, 100 klatek; wzrost pamięci
4096×4096. Oczekiwano: zgodność hashy, mniej kopii, odświeżenie widoku po
wroście. Wynik zgodny.

## Ograniczenia i otwarte bramki

- Liczba kopii jest accountingiem strukturalnym (dekodowanie base64 vs widok +
  `ImageData.set`), nie pomiarem alokacji przez profiler pamięci. Profil
  alokacji (sterta WASM/JS) na sprzęcie — OPEN.
- `RendererFrameScene.rgba` pożyczony: konsument musi skopiować (`slice()`),
  jeśli zatrzymuje go między wywołaniami (testy PF06–PF08 tak robią).
- Ścieżka buforowa jest dostarczona i przetestowana (`projectFrame`,
  `RendererSync`); `CanvasViewport` nadal projektuje scenę przez legacy
  `projectShapes` (własny RGBA), aby nie regresować istniejących testów UI z
  fake rendererami. Przełączenie UI na ścieżkę buforową + przyrostowy sync to
  osobna integracja — OPEN.
- Brak PNG na ścieżce interakcji; eksport PNG pozostaje na ścieżce legacy.