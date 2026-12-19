# PF11 — Kolejkowanie klatek (frame queueing)

Karta: [PF11](../../v4/PF.md#pf11) · M5-04 · P0 · Alfa · wymaga PF04.

## Zakres

Scalanie ruchów wskaźnika do ostatniej pozycji na klatkę animacji z zachowaniem
końcowego zdarzenia. Nowy moduł `apps/web/src/canvas/frameQueue.ts`
(`PointerFrameQueue`, niezależny od frameworka, z wstrzykiwalnym schedulerem)
jest wpięty w `CanvasViewport.tsx` dla podglądu przeciągania/resize/marquee oraz
panowania. Pierwsza aktualizacja w klatce stosowana jest natychmiast (leading
edge), kolejne są scalane do ostatniej i stosowane na granicy klatki (trailing
edge). `flush()` stosuje ostatnią oczekującą pozycję synchronicznie przy
puszczeniu wskaźnika; `cancel()` porzuca ją przy utracie wskaźnika.

Commit geometrii nadal następuje dokładnie raz, na `pointerUp`, z pozycji
zdarzenia końcowego (nie z podglądu), przez istniejące `updateNodeCommand` →
`onCommand` → `DocumentStore.applyBatch` (jedna operacja historii, undo/redo,
stabilne ID). Model dokumentu nie jest mutowany poza API komend.

## Odbiór i próba negatywna (testy deterministyczne)

- `apps/web/src/canvas/frameQueue.test.ts` (5 testów): leading edge; scalanie
  serii 50 ruchów do ostatniej pozycji na klatkę; zachowanie końcowego zdarzenia
  przy puszczeniu przed klatką (`flush`); `cancel` po utracie wskaźnika
  przywraca spójny stan bez commitu; nowa klatka zaczyna nowy leading edge.
- `apps/web/src/canvas/canvas.test.tsx` — test „PF11 coalesces a pointer-move
  burst…”: przeciągnięcie prostokąta serią ruchów w jednej klatce (Alt omija
  snap), podgląd scalany do ostatniej pozycji, puszczenie przed następną klatką
  → dokładna pozycja końcowa (202,23) i jedna operacja historii (rewizja 7→9:
  utworzenie + jeden ruch); utrata wskaźnika (`pointerCancel`) w trakcie drag
  → brak commitu, geometria bez zmian.
- Istniejące testy drag/resize/marquee/pan (54) pozostają zielone — leading edge
  zachowuje synchroniczny podgląd dla pojedynczego ruchu.

## Kroki reprodukcji i rzeczywiste wyniki

Host (pomiar lokalny, nie cel na innym sprzęcie): Linux 7.0.0-48-generic
x86_64, Intel Core i5-7400 @ 3.00GHz, 4 rdzenie, 23403 MiB RAM; Node v22.23.5,
pnpm 9.15.0, rustc 1.100.1.

```bash
pnpm --filter web exec vitest run src/canvas/canvas.test.tsx src/canvas/frameQueue.test.ts
```

Wynik: `Test Files 2 passed (2)`, `Tests 60 passed (60)` (54 istniejące canvas
+ 1 test komponentu PF11 + 5 testów kolejki). Bazowe SHA: `65236f3`.

Wejście: fixture `benchmarks/native/adapter/fixtures/m1-04-rects.json`
(rewizja 7) + prostokąt „Box M” (300,80,50,40). Oczekiwano: scalanie do
ostatniej pozycji, dokładny commit końcowy, jedna operacja historii, spójny
stan po utracie wskaźnika. Wynik zgodny z oczekiwaniem.

## Ograniczenia i otwarte bramki

- Kolejka używa `requestAnimationFrame` przeglądarki; w jsdom testy sterują
  schedulerem ręcznie. Rzeczywisty timing klatek (60 Hz) na sprzęcie jest
  przedmiotem PF12 (budżet interakcji K07) — OPEN.
- PF11 nie zmienia ścieżki renderera WASM; współdzieli leading-edge z
  istniejącymi testami, aby nie regresować synchronicznego podglądu.
- Dowód wejścia (ślad zdarzeń) jest pokryty testami deterministycznymi;
  ręczny ślad na urządzeniu dotykowym — OPEN (wymaga sprzętu).