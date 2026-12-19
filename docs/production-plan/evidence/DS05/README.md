# DS05 — Właściwości komponentów

**Karta:** `DS05` (M2-04, P1, wymaga warunków pakietu). **Base SHA:** `343392c`. **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/components.ts`
  - Dodano typowe definicje `ComponentPropertyType = "boolean" | "text" | "select"` i `ComponentProperty { name, type, default, options?, target? }`.
  - `validateComponentPropertyValue(prop, value)`: walidacja typu i opcji wyboru; błąd zawiera nazwę właściwości i typ.
  - `findComponentProperty`, `defaultPropertyValues`.
  - `validateComponentDefinition`: waliduje nazwy właściwości (`^[A-Za-z][A-Za-z0-9_-]*$`), duplikaty, kolizję z `overrides_whitelist`, wymagane niepuste `options` dla `select`, brak `options` dla innych typów, zgodność `default` z typem oraz ścieżkę `target` (`parsePropertyPath`).
  - `validateOverrideEntry`: najpierw sprawdza zadeklarowaną właściwość (typ), potem dotychczasową whitelistę ścieżek.
  - `resolveInstance`: scala wartości domyślne z nadpisaniami instancji, stosuje `target` do węzła szablonu (`applyPropertyToNode`), zwraca `property_values` i dodaje właściwości do `overridden_keys`/`inherited_keys`; błędny typ zgłasza `invalid_override` i nie nadpisuje poprawnej wartości.
- `packages/core/src/index.ts`: `Component.properties` i `Component.slots` (DS06) w modelu, walidacji struktury, `documentToRustWire` i `rustWireToDocument`.
- `packages/core/src/migrations.ts`: nowe opcjonalne cechy formatu `components.properties` i `components.slots` w `SUPPORTED_FORMAT_FEATURES` i `computeRequiredFeatures`. Format pozostaje `format_version = 1`; pola są opcjonalne, więc migracja nie jest potrzebna (test w `format-migrations.test.ts`).
- `benchmarks/native/core/src/components.rs`, `lib.rs`: parytet Rust — `ComponentProperty`, `ComponentPropertyType`, `ComponentSlot`, walidacja, `validate_override_entry`, `validate_component_property_value`, `default_property_values`, `resolve_instance` z `property_values` i stosowaniem `target`. Pola są opcjonalne w serde (parytet wire). Projektja WASM korzysta z `resolve_instance`, więc ukrycie ikony i zmiana tekstu działają w renderze bez zmian w `projection.rs`.
- `packages/core/src/ds-components.fixture.ts`, `ds-components.test.ts`, `ds-components-evidence.test.ts`.

## Odbiór — wyłącz ikonę i zmień podpis bez odłączenia od źródła

Wejście: komponent `Button` (`comp-btn`) z węzłami `btn-root`, `btn-icon` (`rect`), `btn-label` (`text`, `"Continue"`) i właściwościami:
`showIcon` (boolean, default `true`, target `btn-icon.visible`), `label` (text, default `"Continue"`, target `btn-label.text.characters`), `tone` (select `[primary, secondary]`, target `paint`).

- Instancja `inst-btn-1` (`kind: "instance"`, `component_ref: comp-btn`).
- `Store.applyBatch` → trzy operacje `SetOverride`: `showIcon=false`, `label="Send invoice"`, `tone="secondary"`.
- Oczekiwane: instancja pozostaje `instance` ze źródłem `comp-btn`; ikona `visible=false`; etykieta `"Send invoice"`; `property_values = {showIcon:false, label:"Send invoice", tone:"secondary"}`; `undo` przywraca domyślne wartości (`showIcon:true`, `label:"Continue"`, `tone:"primary"`), `redo` ponownie stosuje nadpisania.
- Rzeczywiste: test `ds-components.test.ts` (3 testy) przeszedł; raport: [schema-report.json](./schema-report.json). Po `undo` ikona znów jest widoczna, a `component_ref` nadal wskazuje `comp-btn`.

## Próba negatywna — niepoprawny typ nie nadpisuje poprawnej wartości

- Stan początkowy: poprawne nadpisania `showIcon=false`, `label="Send"`.
- `SetOverride showIcon="no"` → `INVALID_OVERRIDE` z komunikatem `property 'showIcon' expects boolean, got string`; `revision` i cały dokument bez zmian (porównanie `JSON.stringify` migawki).
- `SetOverride tone="ghost"` → `INVALID_OVERRIDE`; `CreateInstance` z `overrides.label = 42` → odrzucone.
- Po próbach `resolveInstance` nadal zwraca `showIcon=false`, `label="Send"`, `tone="primary"`.
- Test schematu odrzuca też: zły typ `default` boolean, `select` default spoza opcji, `select` bez opcji, nieznany `target`, duplikat nazwy, niepoprawną nazwę.

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# 2 files passed, 4 tests passed

DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# 2 files passed, 4 tests passed; wygenerowano docs/production-plan/evidence/DS05/schema-report.json

pnpm --filter @layouthero/core exec vitest run src/format-migrations.test.ts
# 1 file passed, 8 tests passed (nowy test DS05/DS06 cech opcjonalnych)

cargo test --locked -p lh-core --offline
# 39 passed; 0 failed (w tym ds05_typed_component_properties_apply_defaults_overrides_and_reject_bad_types)

pnpm --filter @layouthero/core run lint
# EXIT 0
```

## Ograniczenia i otwarte bramki

- Brak dedykowanego UI edycji właściwości w `ComponentInstanceInspector` / `ComponentLibrarySection`; właściwości działają w modelu, walidacji, komendach `SetOverride`/`ResetOverride`/`CreateInstance`, imporcie/eksporcie JSON i projekcji WASM. UI właściwości pozostaje OPEN.
- Warianty (`variants[].properties`) nadal używają ścieżek właściwości, nie nazw właściwości.
- Wpis w GitHub #2 pozostaje OPEN (nie edytowano trackera).
