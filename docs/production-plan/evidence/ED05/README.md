# ED05 — Wklej w miejscu

**Zadanie:** ED05 (M1-09). **Wynik:** przeliczanie współrzędnych względem docelowej ramki niezależnie od zoomu oraz wybór rodzica przy zablokowanym celu.

## Zakres

- `packages/core/src/clipboard.ts`:
  - `serializeClipboard()` zapisuje `frame_origin` — origin najbliższej ramki źródłowej (lub samej ramki, jeśli zaznaczono ramkę; `null` na korzeniu strony).
  - `planClipboardPaste()` w trybie `mode: "in-place"` liczy `delta = targetParentOrigin - sourceOrigin`; zoom jest walidowany (musi być skończony i > 0), ale nie wpływa na geometrię dokumentu.
  - `isNodeBlocked()` wykrywa zablokowany cel lub przodka; wynik to `LOCKED_TARGET` z listą `parent_choices` (niezablokowani przodkowie + korzeń strony `{ id: null, name: "Strona" }`).
  - `remapClipboardPayload()` nadaje nowe ID; operacje `CreateNode` idą przez `DocumentStore.applyBatch()`.
- `apps/web/src/editor/useClipboard.tsx`: skrót `Mod+Shift+V` (`paste-in-place`) oraz dialog `Wybierz rodzica` z przyciskami wyboru i `Anuluj`; wybór korzenia wstawia węzeł z `parent_id: null`.
- `apps/web/src/editor/commands.ts`, `EditorChrome.tsx`: polecenie `Wklej w miejscu` i mapowanie skrótu.

## Odbiór

- **Wejście:** punkt w ramce źródłowej o geometrii globalnej `(x=112, y=74)` mieszczący się w ramce źródłowej `(x=100, y=50)`, lokalna pozycja `12,24`; ramka docelowa `(x=300, y=200)` na tej samej stronie; test symuluje zoom `0.25` i `2`.
- **Oczekiwanie:** po wklejeniu w miejscu do ramki docelowej lokalna pozycja pozostaje `12,24` przy obu zoomach.
- **Wynik:** `packages/core/src/clipboard.test.ts` → test `keeps local position 12,24 when pasting between frames at 25% and 200% zoom` zaliczony.
- **Test web:** `apps/web/src/editor/clipboard.test.tsx` → test ED05 zaliczony: po zaznaczeniu ramki docelowej, zablokowaniu jej i `Ctrl+Shift+V` pojawia się dialog `Wybierz rodzica` z komunikatem `Cel jest zablokowany...`; wybór `Strona (root)` tworzy węzeł z `parent_id: null` i geometrią `(12, 24)` (rewizja 2 → 3), a dialog znika.

## Próba negatywna

- **Wejście:** ramka docelowa zablokowana (`Zablokowana` w inspektorze, rewizja 2), w schowku sesji punkt `Point`.
- **Oczekiwanie:** brak cichego wklejenia do zablokowanego celu; użytkownik dostaje wybór rodzica.
- **Wynik:** test web ED05 zaliczony; dialog `Wybierz rodzica` z przyciskiem `Strona (root)` i `Anuluj`; wybór korzenia wkleja poprawnie. Test core `requests a parent choice when the target frame is locked` potwierdza kod `LOCKED_TARGET` i listę `parent_choices`.

## Uruchomione polecenia (2026-12-19)

```sh
pnpm --filter @layouthero/core exec vitest run src/clipboard.test.ts
# Tests  15 passed (15)

pnpm --filter web exec vitest run src/editor/clipboard.test.tsx
# Tests  6 passed (6)

pnpm run typecheck
# TYPECHECK_EXIT=0
```

## Ograniczenia i otwarte bramy

- Test macierzy zoomu jest testem jednostkowym modelu (0.25 i 2), nie testem wizualnym w przeglądarce; transformacja kamery/zoomu w rendererze nie jest tu zmieniana.
- Brak realnego E2E w Chromium (brak przeglądarki w środowisku); pozostaje OPEN.
- Brak przeglądu wizualnego i aktualizacji GitHub #2 / trackera — OPEN.
