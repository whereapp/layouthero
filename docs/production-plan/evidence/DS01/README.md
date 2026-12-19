# DS01 — Typy tokenów

**Karta:** `DS01` (M2-03, wymaga warunków pakietu). **Base SHA:** `65236f3`. **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/tokens.ts`
  - Dodano opcjonalne `tier: "base" | "semantic" | "component"` na `Token` (bez łamania dokumentów bez tego pola) i walidację: `base` nie może aliasować, `semantic` nie może aliasować `component`; błąd `TIER_VIOLATION` wskazuje token i pełną ścieżkę `tokens[i]....`.
  - `parseDimensionValue` / `parseTypedTokenValue` dla `spacing` i `radius`: jawne jednostki `px`, `rem` (mapowanie `1rem = 16px`) jako string (`"1.5rem"`) lub obiekt `{ value, unit }`; liczby pozostają zgodnym wstecznie `px` (implicit). Jednostki czasu (`ms`, `s`) i nieznane jednostki są odrzucane z pełną ścieżką tokenu (`tokens[i].value` + nazwa tokenu, np. `semantic.gap.md`).
  - `tokenTypeGraph(tokens)` zwraca graf typów: węzły z `tier`, `kind`, aliasami i `aliased_by`, krawędzie `alias` / `modes.light` / `modes.dark` oraz `by_tier`.
- `packages/core/src/index.ts`: `Token.tier` / `Token.extensions` w schemacie kanonicznym, walidacji struktury, `documentToRustWire` i `rustWireToDocument`; kody błędów `TIER_VIOLATION`, `MISSING_TOKEN_VALUE`.
- `packages/core/src/dtcg.ts`: import DTCG obsługuje `px` i `rem` (mapowanie na `px`), odrzuca `ms`/`s` z komunikatem o jednostce czasu i ścieżką DTCG.
- `benchmarks/native/core/src/tokens.rs`, `dtcg.rs`, `lib.rs`: parytet Rust — `Token.tier`, `Token.extensions`, `parse_dimension_value` (px/rem, odrzucenie czasu z pełną ścieżką), walidacja tierów i test `ds01_ds02_token_units_tiers_and_missing_mode_values`.

## Odbiór — zmiana bazy odstępów i propagacja o dwa poziomy

Wejście: łańcuch `space.base` (`base`, `16px`) → `semantic.gap.md` (`semantic`, alias) → `component.card.gap` (`component`, alias), węzeł karty powiązany `gap` z `component.card.gap`.

- Przed zmianą: `resolveToken(component.card.gap)` = `{ kind: "spacing", value: 16 }`, ścieżka aliasów `[tok-space-component, tok-space-semantic, tok-space-base]`.
- Zmiana przez `DocumentStore.applyBatch` → `UpdateToken` na `space.base` = `{ value: 20, unit: "px" }`.
- Po zmianie: `semantic.gap.md` = 20, `component.card.gap` = 20, `resolveNodeLayout` węzła `gap: 20`.
- `undo` przywraca 16, `redo` ponownie daje 20.

Pełny zapis: [type-graph.json](./type-graph.json) (8 węzłów, 4 krawędzie, `by_tier`: base 4, semantic 2, component 2).

## Próba negatywna — czas w miejscu długości

Wejście: `semantic.gap.md` z wartością `"150ms"` oraz `{ value: 150, unit: "ms" }`.

- Oczekiwane: odrzucenie `INVALID_FORMAT`, komunikat z pełną ścieżką (`tokens[0].value` / `tokens[1].value` + nazwa tokenu) i słowem `time unit 'ms'`; brak częściowego zapisu.
- Rzeczywiste (test `packages/core/src/ds-tokens.test.ts`): oba warianty odrzucone; `UpdateToken` zwraca błąd, `revision` i treść dokumentu bez zmian; import DTCG `space.slow = "150ms"` daje `UNSUPPORTED_DTCG_VALUE` ze ścieżką `space.slow`.
- Dodatkowo odrzucono nieznaną jednostkę `12vh` oraz alias w warstwie `base` (`TIER_VIOLATION`).

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/ds-tokens.test.ts src/tokens.test.ts src/ds-evidence.test.ts
# 3 files passed, 18 tests passed (DS01: 2 testy + test grafu w ds-evidence)

DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-evidence.test.ts
# 4 passed; wygenerowano type-graph.json

cargo test -p lh-core --locked --offline
# 38 passed; 0 failed

pnpm run typecheck
# EXIT 0
```

## Ograniczenia i otwarte bramki

- Formularze w `LibraryPanel` nadal edytują spacing/radius jako liczby `px` (bez przełącznika `rem` i bez wyboru `tier`); jawne jednostki i `tier` są dostępne w modelu, komendach, DTCG i imporcie/wymianie. Dedykowany UI edycji `tier`/`rem` pozostaje OPEN.
- `rem` jest mapowane stałą `16px`; brak konfigurowalnej bazy typografii (poza zakresem karty).
- Brak weryfikacji wizualnej w przeglądarce dla tego artefaktu; dowód jest funkcjonalny (testy + graf typów).
