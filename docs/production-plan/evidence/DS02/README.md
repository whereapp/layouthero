# DS02 — Dziedziczenie trybów

**Karta:** `DS02` (M2-03, wymaga DS01). **Base SHA:** `65236f3`. **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/tokens.ts`
  - Ujednolicono rozwiązywanie tokenu w `walkTokenResolution` i opublikowano `explainTokenResolution(tokens, id, theme)` zwracające tabelę kroków (`rows`: `source: mode | explicit_fallback | missing`, `action: value | alias | missing`, `target`, `value`) oraz `trail`, `used_fallback`, `missing_theme_value`.
  - Ustalono pierwszeństwo: lokalne nadpisanie węzła (`node.overrides`) > wartość trybu (`token.modes[theme]`) > jawny fallback (`token.alias` / `token.value`).
  - Tokeny „mode-only” (brak `value`, ale co najmniej jeden wpis `modes`) są poprawnymi dokumentami; dla trybu bez wpisu i bez fallbacku zwracany jest błąd `MISSING_TOKEN_VALUE` z pełnym łańcuchem `trail` (`id1 -> id2`) i nazwą tokenu — nigdy domyślny kolor czarny.
- `apps/web/src/canvas/LibraryPanel.tsx`: brak rozwiązania koloru nie jest już wyświetlany jako `#000000`; lista pokazuje `brak wartości` i `title` z błędem rozwiązania.
- `benchmarks/native/core/src/tokens.rs`: parytet Rust — walidacja tokenów mode-only i błąd „no value for artwork theme … chain” w `resolve_token`.

## Odbiór — zmiana wyłącznie ciemnego trybu jednej instancji

Wejście: `surface.card` (Light `#ffffff`, Dark `#202431`), `accent.action` (Light `#5849d5`, Dark `#b2a9ff`), węzeł powiązany z `surface.card`, węzeł z lokalnym nadpisaniem `paint = rgb(200,30,30)`, węzeł powiązany z `accent.action`.

- Zmiana przez `UpdateToken` tylko `surface.card.modes.dark` → `rgb(10,12,20)`.
- Oczekiwane: ciemny węzeł `surface.card` = `rgb(10,12,20)`; pozostali bez zmian.
- Rzeczywiste: Light `surface.card` nadal `#ffffff`; lokalne nadpisanie nadal `rgb(200,30,30)`; `accent.action` Light/Dark bez zmian; `undo` przywraca Dark `rgb(32,36,49)`.

Tabela rozwiązań: [resolution-table.json](./resolution-table.json).

| Przypadek | Tryb | Precedens | Wynik |
|---|---|---|---|
| lokalne nadpisanie węzła | dark | local > mode | `rgb(200,30,30)` |
| `surface.card` | dark | mode | `rgb(32,36,49)` |
| `surface.card` | light | mode | `#ffffff` |
| `surface.fallback` (fallback `#f0f0f0`) | dark | explicit fallback (`used_fallback: true`, `missing_theme_value: true`) | `#f0f0f0` |
| `semantic.light_surface` → `surface.light_only` | dark | missing | błąd `MISSING_TOKEN_VALUE` |

## Próba negatywna — brak wartości w całym łańcuchu

Wejście: `surface.light_only` (tylko `modes.light`, `value: null`) + alias `semantic.light_surface`.

- Oczekiwane: w trybie dark błąd z pełnym łańcuchem zamiast `#000000`.
- Rzeczywiste: `explainTokenResolution` → `ok: false`, `error.code: "MISSING_TOKEN_VALUE"`, komunikat zawiera `tok-alias-light -> tok-light-only` i `surface.light_only`; `rows` kończy się `missing:missing`; `resolveToken` zwraca ten sam błąd; token z tylko `modes.dark` odrzuca również `light`. Token bez aliasu, wartości i trybów nadal jest odrzucany przez walidację.

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/ds-tokens.test.ts src/tokens.test.ts src/ds-evidence.test.ts
# 3 files passed, 18 tests passed (DS02: 2 testy + tabela w ds-evidence)

DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-evidence.test.ts
# 4 passed; wygenerowano resolution-table.json

pnpm --filter web exec vitest run src/canvas/tokens.test.tsx
# 3 passed

cargo test -p lh-core --locked --offline
# 38 passed; 0 failed
```

## Ograniczenia i otwarte bramki

- Jawne nadpisanie koloru węzła nadal pochodzi z `node.overrides.paint`; brak osobnego UI edytującego tylko tryb Dark pojedynczego węzła (zmiana jest przez komendę `UpdateToken` / panel biblioteki).
- `explainTokenResolution` jest funkcją modelu/API; UI nie renderuje jeszcze pełnej tabeli kroków, tylko komunikat statusu i brak `#000000`.
- Pełny przebieg `pnpm test` i `cargo test --locked --workspace --offline` opisano w podsumowaniu końcowym zadania; wpis w GitHub #2 pozostaje OPEN (nie edytowano trackera).
