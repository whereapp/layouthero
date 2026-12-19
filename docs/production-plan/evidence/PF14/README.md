# PF14 — Wirtualizacja warstw

Karta: [PF14](../../v4/PF.md#pf14) · M5-04 · P1 · Alfa · wymaga PF13.

- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, MemTotal 23964884 kB
- Toolchain: Node v22.23.5, pnpm 9.15.0
- Status: PASS (jsdom). Profil DOM w prawdziwej przeglądarce przy 5000 warstwach — OPEN (nie uruchamiano osobnego trace'u Chrome).

## Zakres

`LayerTree` nadal buduje pełną logiczną listę wierszy (filtr, zwijanie, klawiatura, fokus). Gdy wierszy jest co najmniej 41, do DOM trafia okno 24 wierszy wokół aktywnego, z buforem w `padding` szacowanym po 32 px. Mniejsze drzewa pozostają w pełni zamontowane. Każdy wiersz ma `aria-posinset` i `aria-setsize` wśród widocznego rodzeństwa. Przycisk `data-testid="layer-toggle-<id>"` zwija rodzica; jeśli aktywny wiersz jest jego potomkiem, fokus logiczny (`aria-activedescendant`) przechodzi na tego rodzica, a fokus klawiatury zostaje na drzewie.

## Odbiór i próba negatywna

Wejście: dokument z korzeniem `root` i 4999 dziećmi `layer-1`…`layer-4999` (razem 5000 węzłów) oraz osobny dokument z grupą `group-a` i dziećmi `child-a1`, `child-a2`.

```sh
pnpm --filter web exec vitest run src/canvas/layerTreeVirtualization.test.tsx --reporter=verbose
```

Wynik na tym hoście (2026-12-19, po wcześniejszym timeoutcie 5 s pod równoległym `cargo`; ponowienie z limitem testu 30 s):

- Test Files 1 passed (1)
- Tests 2 passed (2)
- `End jumps to layer 5000 of 5000…` 23806 ms
- `negative test: collapsing parent…` 95 ms

Odbiór: `End` aktywuje `Layer 4999` (`aria-posinset=4999`, `aria-setsize=4999`, `aria-activedescendant` wskazuje ten wiersz). Liczba `treeitem` przed i po `End` jest ≤ 40 i > 5. `Enter` woła wybór `layer-4999`.

Próba negatywna: po `End` na `Child A2` klik `layer-toggle-group-a` ustawia `aria-expanded=false` na `Group Alpha` i przenosi `aria-activedescendant` na ten wiersz. `document.activeElement` pozostaje drzewem.

Regresja istniejących drzew (poniżej progu wirtualizacji):

```sh
pnpm --filter web exec vitest run src/canvas/canvas.test.tsx --testTimeout=20000
```

- Test Files 1 passed (1), Tests 55 passed (55), 34.12 s

```sh
pnpm --filter web exec vitest run src/editor/editor.test.tsx --testTimeout=20000
```

- Test Files 1 passed (1), Tests 29 passed (29), 106.12 s

Pierwszy wspólny przebieg `layerTreeVirtualization` + `canvas.test` + `editor.test` pod obciążeniem `cargo` zakończył się 13 timeoutami 5 s (nie asercjami). Osobne ponowienia: canvas 55/55, editor 29/29.

## Ograniczenia

- Okno jest sterowane aktywnym wierszem, nie pomiarem `getBoundingClientRect` (jsdom nie ma layoutu). W przeglądarce drzewo nadal ma `max-height: 360px` i `overflow: auto`.
- 23.8 s pierwszego testu obejmuje budowę dokumentu 5000 węzłów przez `fromJson`, nie samą liczbę węzłów DOM.
