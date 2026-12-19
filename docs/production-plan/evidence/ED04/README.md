# ED04 — Kopiowanie stylu

**Zadanie:** ED04 (M2-03). **Wynik:** kopiowanie i wklejanie wyglądu bez zmiany pozycji, treści i ID, z zachowaniem zgodnych referencji tokenów i listą pominiętych pól dla niezgodnego typu.

## Zakres

- `packages/core/src/clipboard.ts`:
  - `copyNodeStyle()` wyodrębnia wygląd: `paint`, `layout`, `size_mode`, `min`, `max`, `typography` (dla tekstu: `font_size`, `font_id`, dodatkowe pola), `token_bindings`; bez geometrii, nazwy, `parent_id`, dzieci i ID. Format `CLIPBOARD_KIND = "layouthero.style"` / wersja 1.
  - `serializeClipboardStyle()` / `parseClipboardStyle()` serializują i walidują JSON stylu.
  - `applyNodeStyle()` i `buildApplyStyleOperations()` stosują tylko zgodne pola i zgodne tokeny; niezgodny typ celu (np. prostokąt dla stylu tekstu) pomija `text.font_size`, `text.font_id` i zwraca listę `skipped`, a niezgodne bindingi tokenów są usuwane. Wynik to operacje `UpdateNode` przez `DocumentStore.applyBatch()` (bez zmiany ID, treści, pozycji).
  - `buildCopyStyleOperations()` buduje operacje kopiowania.
- `apps/web/src/editor/commands.ts`, `EditorChrome.tsx`: `Kopiuj styl` (`Mod+Alt+C`) i `Wklej styl` (`Mod+Alt+V`).
- `apps/web/src/editor/useClipboard.tsx`: kopiowanie stylu do schowka sesji i systemowego (`writeSystemClipboardText`), wklejanie stylu z sesji lub schowka systemowego, komunikat `Skopiowano styl.` / `Wklejono styl.` / `Wklejono styl. Pominięto pola: ...`.
- `apps/web/src/editor/clipboardSession.ts`: przechowywanie stylu w pamięci sesji.

## Odbiór

- **Wejście:** tekst źródłowy `Source` z fontem 28 / `inter-bold-4.0`, wypełnieniem czerwonym, układem kolumnowym i bindingiem `fill` do tokenu `Color/Primary`; dwa teksty docelowe `Target A`, `Target B` z innymi słowami, pozycjami i rozmiarem fontu; prostokąt `Rect target`; test web przez `ProjectDesign` z mock IndexedDB.
- **Oczekiwanie:** po skopiowaniu stylu i wklejeniu na oba teksty zmienia się wygląd (paint, layout, font 28, binding tokenu), a słowa, nazwy i geometria (w tym obrót 15° dla `Target A`) zostają bez zmian.
- **Wynik:** test web ED04 zaliczony: `Target A` ma `characters = "Pierwszy napis"`, geometrię `{x:110,y:220,width:140,height:40,rotation:15}`, nazwę `Target A`, `paint` i `layout` źródła, `font_size = 28`, `font_id = "inter-bold-4.0"`, `token_bindings.fill = tok-color`; `Target B` zachowuje `"Drugi napis"` i geometrię `{x:400,y:500,width:160,height:44,rotation:0}`, a styl jest przeniesiony. Rewizje 1 → 2 → 3.
- Test core `moves text style to two other text nodes without changing words or positions` zaliczony.

## Próba negatywna

- **Wejście:** ten sam skopiowany styl tekstu wklejony na prostokąt `Rect target`.
- **Oczekiwanie:** niezgodny typ nie dostaje pól tekstowych; użytkownik widzi listę pominiętych pól; geometria i brak treści bez zmian.
- **Wynik:** test web ED04 zaliczony: komunikat `Wklejono styl. Pominięto pola: text.font_size, text.font_id.`, rewizja 3 → 4, `Rect target` zachowuje geometrię `{x:20,y:30,width:50,height:60,rotation:0}`, brak `text`, ale dostaje zgodny `paint` źródła. Test core `skips incompatible target type and lists skipped fields; drops incompatible token bindings` zaliczony.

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

- Dowód to diff właściwości w testach modelu i UI (asercje pól), bez wizualnego porównania pikseli w przeglądarce; przegląd wizualny pozostaje OPEN.
- Brak realnego E2E w Chromium (brak przeglądarki); test UI w jsdom.
- Brak aktualizacji GitHub #2 / trackera — OPEN.
