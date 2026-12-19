# ED02 — Wklejanie między plikami

**Zadanie:** ED02 (M2-02). **Wynik:** wklejanie między dokumentami z przenoszeniem tylko użytych zasobów, przemapowaniem odwołań i wyborem przy kolizji nazw komponentów bez nadpisywania obcego komponentu.

## Zakres

- `packages/core/src/clipboard.ts`:
  - `serializeClipboard()` zapisuje w payloadzie tylko użyte zasoby (manifest wpisów), użyte komponenty i tokeny z domknięciem zależności; brak wpisu manifestu dla użytego zasobu to błąd zamiast wiszącego `asset_ref`.
  - `remapClipboardPayload()` i `planClipboardPaste()`:
    - zasoby: `targetAssetHashes` wyznacza zasoby już obecne w celu; zwracane `assets` zawiera tylko nowe wpisy (jeden plik na SHA-256, nawet dla wielu warstw),
    - komponenty: kolizja ID lub nazwy zwraca `COMPONENT_CONFLICT` z listą `conflicts` (źródłowe ID, nazwa, powód, istniejące ID/nazwa) i **nie nadpisuje** istniejącego komponentu; wybór `use-existing` używa istniejącego, `keep-both` tworzy nowy komponent z unikalną nazwą `… (kopia)` i nowym IDs oraz przemapowuje `component_ref` instancji,
    - tokeny: przenosi brakujące tokeny i aliasy; zgodne definicje są współdzielone,
    - węzły dostają nowe ID; zapis przez `CreateNode`, `CreateComponent`, `CreateToken` w `DocumentStore.applyBatch()`.
- `apps/web/src/editor/useClipboard.tsx`: kopiowanie ładuje manifest i bajty zasobów przez `assetPersistence.load()`, wklejanie zapisuje tylko nowe zasoby przez `assetPersistence.save()`, pokazuje dialog `Kolizja komponentów` z przyciskami `Użyj istniejącego: <nazwa>` / `Zachowaj obie kopie: <nazwa>` / `Anuluj`; wklejanie między projektami działa przez schowek sesji (wspólny moduł karty).
- `apps/web/src/routes/Design.tsx`: hook schowka podpięty do stanu projektu i trwałości zasobów.

## Odbiór

- **Wejście:** projekt źródłowy `proj-src` z dwiema warstwami `image` (`Photo A`, `Photo B`) wskazującymi ten sam PNG (`sha256`), z jednym plikiem zasobu w IndexedDB; projekt docelowy `proj-dst` z pustą stroną. Test web: kopiuj `Photo A` → wklej do celu (zapis), kopiuj `Photo B` → wklej do celu; mock systemowego schowka odmawia, więc działa schowek sesji.
- **Oczekiwanie (manifest A i B):** po pierwszym wklejeniu cel ma 1 warstwę i 1 nowy plik zasobu; po drugim ma 2 warstwy i nadal 1 plik zasobu (ten sam SHA-256); źródło ma nadal 2 warstwy i 1 zasób, bez zmian.
- **Wynik:** test web ED02 zaliczony:
  - manifest/docel: `repo.listProjectAssets("proj-dst")` → 1 zasób po pierwszym wklejeniu i nadal 1 po drugim; po ponownym otwarciu celu węzły `["Photo A", "Photo B"]` z `asset_ref = sha`;
  - źródło: `repo.listProjectAssets("proj-src")` → 1 zasób, dokument źródłowy nadal `["Photo A", "Photo B"]` z tym samym `asset_ref`;
  - każdy krok przez rewizję (2, potem 3) i zapis do IndexedDB.
- Test core `moves only used assets and leaves the source document unchanged` zaliczony (payload zawiera tylko użyty zasób; dokument źródłowy bez mutacji). Test core `copies referenced tokens when pasting into a document without them` potwierdza przenoszenie tokenów.

## Próba negatywna

- **Wejście:** projekt źródłowy z komponentem `Card` (`comp-src`, czerwony) i instancją `Card instance`; projekt docelowy z obcym komponentem `Card` (`comp-foreign`, inny kolor). Test web wkleja instancję do celu.
- **Oczekiwanie:** pojawia się wybór; obcy komponent nie jest zastępowany ani zmieniany; po wyborze `Zachowaj obie kopie` powstaje nowy komponent z unikalną nazwą, a instancja wskazuje nowy komponent.
- **Wynik:** test web ED02 zaliczony: dialog `Kolizja komponentów` z tekstem `... Nie zostanie nadpisany ...` i `„Card”`; po kliknięciu `Zachowaj obie kopie: Card` rewizja 1 → 2, dokument ma 2 komponenty, `comp-foreign` jest identyczny z przed wklejeniem (deep equal), nowy komponent ma nazwę `Card (kopia)`, a `component_ref` instancji wskazuje nowy komponent, nie `comp-foreign`. Test core `shows a choice on component name collision and never replaces the foreign component` potwierdza także kod `COMPONENT_CONFLICT` i oba wybory.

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

- Dowód manifestu A i B to asercje repozytorium IndexedDB i dokumentów w teście integracyjnym (liczby i SHA-256), nie pełny eksport archiwów `.lhproj` z UI.
- Wklejanie między projektami w jednej karcie używa schowka sesji; przy dozwolonym systemowym schowku payload JSON nie zawiera bajtów zasobów (tylko manifest), więc wklejenie w innej karcie może wymagać ponownego wyboru pliku — poza zakresem tego testu.
- Brak realnego E2E w Chromium i brak przeglądu wizualnego — OPEN.
- Brak aktualizacji GitHub #2 / trackera — OPEN.
