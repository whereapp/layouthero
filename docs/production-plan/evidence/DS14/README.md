# DS14 — Macierz komponentu

**Zadanie:** `DS14` (M2-06, wymaga DS05). **Wynik:** biblioteka pokazuje macierz komponentu — dla każdej kombinacji osi wariantów kartę z przykładami rozmiarów S/M/L, trybów Light/Dark i długiej etykiety oraz przyciskami wstawienia z klawiatury; kombinacje niedozwolone są wyjaśnione zamiast pustego przykładu.

## Co zmieniono

- `apps/web/src/canvas/componentMatrix.ts`
  - `buildComponentMatrix(document, component)` buduje iloczyn kartezjański wartości osi wariantów i waliduje każdą kombinację przez `validateVariantSelection`.
  - Dla wspieranej kombinacji wylicza `resolveInstance` w trybie `light` i `dark` (kolor roota) oraz etykietę standardową i długą (`Potwierdź i wyślij formularz do zespołu`).
  - `buildLongLabelOverride(component)` wybiera dozwolone nadpisanie tekstu z `overrides_whitelist` (`text.characters`, `*.text.characters` lub `text`), więc długa etykieta nie odłącza instancji od źródła.
- `apps/web/src/canvas/ComponentMatrixSection.tsx`
  - Sekcja **Macierz komponentu — galeria stanów** (`data-testid="component-matrix"`).
  - Karta wspieranej kombinacji (`data-supported="true"`, `data-combination="..."`): podglądy rozmiarów S/M/L, tryby Light/Dark, długa etykieta, przyciski **Wstaw standard** i **Wstaw długą etykietę**.
  - Klawiatura: `Enter`/`Spacja` na przycisku wstawia instancję z wariantem kombinacji; stan `role="status"` zapisuje wynik (`klawiatura: tak`).
  - Karta niedozwolonej kombinacji (`data-supported="false"`, `role="note"`): etykieta **Niedozwolona kombinacja** i komunikat walidacji (np. `variant combination {...} is not defined on component ...`), bez przycisku wstawienia.
- `apps/web/src/canvas/ComponentLibrarySection.tsx`
  - Sekcja macierzy jest częścią panelu wybranego komponentu; `handleInsertMatrixExample` tworzy instancję przez `createInstanceCommand` z wariantem i nadpisaniem długiej etykiety, zaznacza ją i przechodzi przez `previewBatch` + `applyBatch`.
  - Poprawka błędu znalezionego w dowodzie: `setComboDraft` czyta wartość `select` przed aktualizacją stanu (wcześniej `e.currentTarget.value` w updaterze dawało `null` po zdarzeniu i psuło wybór kombinacji wariantu w przeglądarce).
- `apps/web/src/canvas/canvas.css`: style siatki macierzy, kart wspieranych/niedozwolonych, podglądów S/M/L i Light/Dark oraz widocznego obrysu fokusu.
- Test `apps/web/src/canvas/components.test.tsx` (nowy przypadek DS14): 2 wspierane i 2 niedozwolone kombinacje w fiksturze `ActionButton` (`tone` × `state`), wyjaśnienie niedozwolonych bez przycisków, rozmiary/tryby/długa etykieta, wstawienie `Enter` (długa etykieta) i `Spacja` (standard) z wariantem i zaznaczeniem instancji.

## Galeria stanów (przeglądarka)

Skrypt [playwright.mjs](./playwright.mjs) tworzy projekt z `kit-saas`, otwiera **Library → Components** i sprawdza komponent `SaaSButton` (`tone: primary | secondary`):

| Stan | Klawisz | Wynik wstawienia | Zrzut |
|---|---|---|---|
| `tone=primary`, standard | `Enter` | instancja `variant.tone=primary`, `overrides={}`, rewizja zapisana, `Ctrl+Z` wraca do 1 instancji | [ds14-keyboard-primary-standard.png](./screenshots/ds14-keyboard-primary-standard.png) |
| `tone=primary`, długa etykieta | `Spacja` | instancja `variant.tone=primary`, `overrides.text.characters="Potwierdź i wyślij formularz do zespołu"`, `Ctrl+Z` wraca do 1 instancji | [ds14-keyboard-primary-long.png](./screenshots/ds14-keyboard-primary-long.png) |
| `tone=secondary`, standard | `Enter` | instancja `variant.tone=secondary`, `overrides={}`, `Ctrl+Z` wraca do 1 instancji | [ds14-keyboard-secondary-standard.png](./screenshots/ds14-keyboard-secondary-standard.png) |
| `tone=secondary`, długa etykieta | `Spacja` | instancja `variant.tone=secondary`, `overrides.text.characters="Potwierdź i wyślij formularz do zespołu"`, `Ctrl+Z` wraca do 1 instancji | [ds14-keyboard-secondary-long.png](./screenshots/ds14-keyboard-secondary-long.png) |

Galeria:

- [ds14-gallery-light.png](./screenshots/ds14-gallery-light.png) i [ds14-gallery-dark.png](./screenshots/ds14-gallery-dark.png) — widok biblioteki w trybie Light/Dark.
- [ds14-cell-tone-primary.png](./screenshots/ds14-cell-tone-primary.png) i [ds14-cell-tone-secondary.png](./screenshots/ds14-cell-tone-secondary.png) — karty wspieranych kombinacji z przykładami S/M/L, Light/Dark i długiej etykiety.
- [ds14-gallery.json](./ds14-gallery.json) — manifest galerii: stany wspierane, tryby, wyniki klawiatury (klawisz, fokus, status, wstawiona instancja, liczba instancji po undo) i próba negatywna.

## Próba negatywna — niedozwolona kombinacja

W tej samej sesji skrypt dodaje oś `state` (`default, disabled`) i reguły wariantu tylko dla `state=default` (`tone=primary`, `tone=secondary`). Macierz pokazuje:

```text
SaaSButton: 2 wspieranych kombinacji, 2 niedozwolonych.
```

Dwie karty `state=disabled` (`data-supported="false"`) mają treść:

```text
Niedozwolona kombinacja: state=disabled, tone=primary
variant combination {"tone":"primary","state":"disabled"} is not defined on component comp-saas-btn
```

i nie mają żadnego przycisku wstawienia. Zrzuty: [ds14-disallowed.png](./screenshots/ds14-disallowed.png), [ds14-disallowed-cell.png](./screenshots/ds14-disallowed-cell.png).

Raport: [ds14-report.json](./ds14-report.json) — `ok: true`, 4/4 wyniki klawiatury `passed`, próba negatywna `passed`, 0 błędów konsoli/strony/HTTP, 0 zewnętrznych żądań; `keyLog` zapisuje `Enter`, `Spacja`, `Control`+`z` z celem `BUTTON`.

## Komendy i wyniki

```sh
pnpm --filter web exec vitest run src/canvas/components.test.tsx
# 4 passed (w tym DS14)

pnpm --filter web run build
# PASS (ostrzeżenie Vite o chunku > 500 kB)

node docs/production-plan/evidence/DS14/playwright.mjs
# ok: true, 4/4 wyniki klawiatury, negative passed
```

## Ograniczenia

- Galeria pokazuje podglądy rozmiarów i trybów jako kolorowe plakietki oparte na rozwiązaniu `resolveInstance` (kolor roota i etykieta), a nie pełne renderowanie komponentu w WASM; pełne wstawienie instancji do dokumentu jest sprawdzane przez `CreateInstance` i autosave.
- Długa etykieta jest nadpisaniem `text` / `text.characters`, zależnie od `overrides_whitelist` komponentu; komponent bez takiego wpisu dostaje standardową etykietę i komunikat w `title`.
- Nie aktualizowano wpisu w GitHub #2; proponowany komentarz: `DS14 DONE — macierz komponentu z przykładami S/M/L, Light/Dark, długiej etykiety, wyniki klawiatury dla każdej wspieranej kombinacji i wyjaśnienie niedozwolonych; dowód docs/production-plan/evidence/DS14/README.md; następne C2-05`.
