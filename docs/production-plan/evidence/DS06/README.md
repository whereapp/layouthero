# DS06 — Sloty

**Karta:** `DS06` (M2-04, P1, wymaga DS05). **Base SHA:** `343392c` (poprzedni commit `a49e0e4`). **Data:** 2026-12-19.

## Co zmieniło się względem bazy

- `packages/core/src/components.ts`
  - `ComponentSlot { name, node_id, allowed_kinds, allowed_components?, min?, max? }` — dozwolone typy dzieci, opcjonalna lista dozwolonych komponentów dla instancji, liczba `min`/`max`, host `node_id`, którego dzieci szablonu są treścią zastępczą (przykład/fallback).
  - `validateComponentDefinition`: waliduje nazwę slotu, istnienie węzła-host, niepuste `allowed_kinds`, `min`/`max` oraz limit jednego slotu treści na komponent.
  - `resolveInstanceSlots(document, instanceNode)`: zwraca dla każdego slotu `fallback_template_node_ids`, `fill_node_ids`, `effective_node_ids`, `using_fallback` i diagnostyki `invalid_slot_fill`.
  - `validateSlotInsertion` i `validateDocumentSlots`: sprawdzają typy dzieci, `max`, dozwolone komponenty oraz spójność dokumentu (wywoływane w `validateStrict`).
- `packages/core/src/commands.ts`: `CreateNode`, `CreateInstance` i `MoveNode` sprawdzają slot instancji przed zapisem i zwracają `SLOT_VIOLATION` z pełnym łańcuchem; nowy kod `ERROR_CODES.SLOT_VIOLATION`.
- `benchmarks/native/core/src/components.rs`, `lib.rs`: parytet Rust — `ComponentSlot`, walidacja definicji slotu, `validate_slots_for_document` w `validate_strict`.
- `benchmarks/native/adapter/src/projection.rs`: gdy instancja ma dzieci w slocie, projekcja WASM pomija poddrzewo fallbacku hosta slotu (hidden w layoutcie i rysowaniu); dzieci slota są renderowane jak dotąd.
- `packages/core/src/ds-components.fixture.ts`, `ds-components.test.ts`, `ds-components-evidence.test.ts`.

## Odbiór — podmień zawartość karty na formularz, zresetuj do przykładu

Wejście: komponent `Card` (`comp-card`) z hostem slotu `card-body`, fallbackiem `card-default-title` i `card-default-text`, slotem `content` (`allowed_kinds: [frame, text, instance]`, `allowed_components: [comp-btn]`, `min: 0`, `max: 2`). Instancja `inst-card-1` bez dzieci.

1. Przed zmianą: `resolveInstanceSlots` → `using_fallback: true`, `effective_node_ids = [card-default-title, card-default-text]`.
2. `applyBatch` → `CreateNode form-root` (`parent_id = inst-card-1`) + `CreateNode form-field` (`parent_id = form-root`).
3. Po zmianie: drzewo instancji: `inst-card-1.children = [form-root]`, `form-root.parent_id = inst-card-1`, `form-field.parent_id = form-root`; slot: `fill_node_ids = [form-root]`, `using_fallback = false`; `validateStrict` OK.
4. `undo` usuwa formularz i wraca do fallbacku; `redo` przywraca formularz.
5. Reset: `DeleteNode form-root` (kaskadowo usuwa `form-field`) → `children = []`, `using_fallback = true`, `effective_node_ids = [card-default-title, card-default-text]`; `validateStrict` OK.

Drzewo instancji i stany: [instance-tree.json](./instance-tree.json).

## Próba negatywna — wstawienie własnego rodzica odrzucone przed zapisem

Wejście: strona z ramką `card-host` zawierającą instancję `inst-card-1`.

- `MoveNode card-host → parent_id = inst-card-1`: odrzucone z `SLOT_VIOLATION`, komunikat `Cannot insert own ancestor card-host into slot of instance inst-card-1; chain: card-host -> inst-card-1`, `details.chain = ["card-host", "inst-card-1"]`; `revision` i dokument bez zmian. `previewBatch` odrzuca tak samo.
- Dodatkowo odrzucone:
  - `CreateNode` kind `image` → `SLOT_VIOLATION`: `does not allow kind 'image'`;
  - `CreateInstance` komponentu `comp-nav` → `SLOT_VIOLATION`: `does not allow component 'comp-nav'`;
  - batch 3 ramek przy `max = 2` → `SLOT_VIOLATION`: `accepts at most 2 child node(s)`, atomowo bez zmian dokumentu;
  - dozwolona instancja `comp-btn` w slocie przechodzi.
- Test schematu odrzuca nieznany host, >1 slot i `min > max`.

## Komendy i wyniki

```sh
DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# 2 files passed, 9 tests passed; wygenerowano docs/production-plan/evidence/DS06/instance-tree.json

cargo test --locked -p lh-core --offline
# 40 passed; 0 failed (w tym ds06_slots_validate_fill_kinds_limits_fallback_and_reject_cycles_chain)

pnpm --filter @layouthero/core run lint
# EXIT 0
```

## Ograniczenia i otwarte bramki

- Obsługiwany jest jeden slot treści na komponent (walidacja odrzuca więcej); wiele nazwanych slotów pozostaje OPEN.
- Pole `min` jest sprawdzane w walidacji dokumentu; pojedyncza operacja wstawienia sprawdza typ, `max` i dozwolone komponenty, a naruszenie `min` kończy batch błędem walidacji.
- Brak dedykowanego UI edycji slotu (wstawianie przez `CreateNode`/`MoveNode`/`CreateInstance` i widok drzewa w istniejącym inspektorze); UI slotów pozostaje OPEN.
- Nie uruchamiano testu wizualnego WASM dla pominięcia fallbacku; zmiana projekcji jest pokryta kompilacją i testami `lh-core`, a pełny `cargo test --workspace` jest uruchamiany na końcu.
- Wpis w GitHub #2 pozostaje OPEN.
