# ED01 — Schowek strukturalny

**Zadanie:** ED01 (M1-09). **Wynik:** model schowka strukturalnego w `packages/core` i podłączenie kopiuj/wklej w edytorze `apps/web`.

## Zakres

- `packages/core/src/clipboard.ts` (nowy, framework-free):
  - `serializeClipboard()` serializuje wybrane podgrafy w kolejności rodzeństwa strony, z geometrią, wersją formatu (`CLIPBOARD_KIND = "layouthero.clipboard"`, `CLIPBOARD_FORMAT_VERSION = 1`), tylko użytymi zasobami, komponentami i tokenami (z domknięciem aliasów i trybów).
  - `parseClipboardPayload()` i `remapClipboardPayload()` walidują format i przemapowują ID bez mutacji źródła.
  - `planClipboardPaste()` tworzy `CreateNode` przez istniejące operacje `DocumentStore.applyBatch()` (walidacja, undo/redo, stabilne ID); usuwa kolizje ID z dokumentem docelowym.
  - `packages/core/src/index.ts` eksportuje moduł schowka.
- `apps/web/src/editor/clipboardSession.ts`: schowek strukturalny i stylu wewnątrz sesji (pamięć modułu) oraz bezpieczne wrappery systemowego schowka zwracające `false`/`null` przy odmowie.
- `apps/web/src/editor/commands.ts`, `EditorChrome.tsx`: polecenia `Kopiuj` (`Mod+C`), `Wklej` (`Mod+V`), `Wklej w miejscu` (`Mod+Shift+V`), `Kopiuj styl` (`Mod+Alt+C`), `Wklej styl` (`Mod+Alt+V`); `Mod+V` oddaje natywne zdarzenie `paste` do obsługi bitmap/SVG.
- `apps/web/src/editor/useClipboard.tsx`, `apps/web/src/routes/Design.tsx`: hook schowka, zapis/odczyt zasobów przez istniejące `assetPersistence` i `rememberAsset`, dialogi wyboru rodzica i kolizji komponentów, nasłuch zdarzenia `paste` na `window`.

## Odbiór

- **Wejście:** grupa `Group 1` z trzema dziećmi (`Child 1`, `Child 2`, `Child 3`) oraz geometrią, kolejnością i dziećmi; test core i test web (mount `ProjectDesign` z mock IndexedDB).
- **Oczekiwanie:** wklejona grupa ma nowe ID, identyczny układ, nazwy, kolejność dzieci i geometrię; źródło bez zmian; operacja przechodzi przez rewizję i undo/redo.
- **Wynik:** `packages/core/src/clipboard.test.ts` → 3 testy ED01 zaliczone (m.in. porównanie drzewa i brak mutacji źródła). `apps/web/src/editor/clipboard.test.tsx` → test ED01 zaliczony: rewizja 1 → 2, 8 węzłów po wklejeniu, nowe ID, `treeShape` wklejonej grupy równy oryginałowi, `Cofnij` wraca do 4 węzłów.
- **Dowód drzewa:** asercje `treeShape()` w teście web porównują `kind`, `name`, `geometry`, `paint`, `text` i dzieci w kolejności.

## Próba negatywna

- **Wejście:** `navigator.clipboard.writeText` i `readText` odrzucają obietnicę (`clipboard denied in test`).
- **Oczekiwanie:** kopia pozostaje w schowku sesji; wklejenie nadal działa; użytkownik widzi komunikat o schowku sesji.
- **Wynik:** test web ED01 zaliczony; komunikat `Systemowy schowek jest niedostępny. Kopia pozostała w schowku tej sesji.` widoczny, wklejenie działa z pamięci sesji. Test core ED01 potwierdza, że payload JSON jest serializowalny i może być użyty jako fallback.

## Uruchomione polecenia (2026-12-19)

```sh
pnpm --filter @layouthero/core exec vitest run src/clipboard.test.ts
# Tests  15 passed (15)

pnpm --filter web exec vitest run src/editor/clipboard.test.tsx
# Tests  6 passed (6)

pnpm run typecheck
# TYPECHECK_EXIT=0 (16 pakietów)
```

## Ograniczenia i otwarte bramy

- Realny E2E w Chromium nie został uruchomiony — w środowisku nie ma przeglądarki Chromium; testy integracyjne działają w jsdom z mockiem `navigator.clipboard`.
- Schowek sesji żyje w pamięci karty i ginie po przeładowaniu; przy dozwolonym systemowym schowku dane idą przez `navigator.clipboard.writeText()` jako JSON.
- Brak wizualnego przeglądu człowieka i brak aktualizacji GitHub #2 / trackera — te bramy pozostają OPEN.
- Brak zmian w `docs/production-plan/v4/*.md`, backlog JSON, `PROJECT-TRACKER.md`.
