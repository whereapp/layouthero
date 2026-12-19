# DS09 — Graf zależności

**Karta:** `DS09` (M2-04, P0, wymaga DS07). **Base SHA:** `276b33a` (scalenie `7980dae`; poprzedni WIP `d1090a3`). **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/components.ts`
  - `componentDependencyEdges` i `detectComponentCycles`: krawędzie bezpośrednie przez zagnieżdżoną instancję szablonu oraz przez `slots[].allowed_components`. Cykl zwraca pełny łańcuch ID i opis każdej krawędzi.
  - `validateComponents` blokuje cykl (komunikat pierwszego cyklu plus struktura `cycle`). `validate` / `validateStrict` odrzucają dokument i przekazują `details.chain`.
  - `componentImpactReport`: domknięcie przechodnie (zawiera zależności bezpośrednie), łańcuchy komponentów, instancje na stronie i w szablonie oraz ramki, które te instancje zawierają.
- `packages/core/src/commands.ts`: `UpdateComponent.patch.slots` ustawia albo czyści sloty przez istniejące `applyBatch` (walidacja, undo/redo, stabilne ID). Cykl przez slot jest odrzucany przed zapisem.
- `benchmarks/native/core/src/components.rs`, `lib.rs`: parytet `component_dependency_edges`, `component_impact_report` i `find_component_cycle` (już w `validate_components`).
- `benchmarks/native/commands/src/lib.rs`: `ComponentPatch.slots` jak w TypeScript.
- `packages/core/src/ds-components.fixture.ts`, `ds-components.test.ts`, `ds-components-evidence.test.ts`.

Szkic z `d1090a3` został zachowany tam, gdzie liczył krawędzie i cykl, i dokończony raportem wpływu oraz odrzuceniem cyklu w komendzie.

## Odbiór — zmiana ikony wskazuje przycisk, kartę i używające ramki

Wejście: `comp-icon` (Icon) zagnieżdżony w `comp-btn-ds09` (węzeł `btn-ds09-icon`), ten zagnieżdżony w `comp-card-ds09` (węzeł `card-ds09-btn`). Strona: `frame-section` → `frame-hero` → `inst-card`, `frame-toolbar` → `inst-button`, `frame-icons` → `inst-icon`, oraz `frame-unused` bez instancji.

- `UpdateComponent comp-icon name = "Glyph"` → OK. Instancje zostają `kind: "instance"` ze swoimi `component_ref`. `undo` przywraca nazwę `Icon`, `redo` ponownie `Glyph`.
- `componentImpactReport(comp-icon)`:
  - bezpośrednia: `comp-btn-ds09`;
  - przechodnie (domknięcie): `comp-btn-ds09`, `comp-card-ds09`;
  - łańcuch karty: `comp-icon → comp-btn-ds09 → comp-card-ds09`;
  - ramki: `frame-section`, `frame-hero` (instancja `inst-card`), `frame-toolbar` (`inst-button`), `frame-icons` (`inst-icon`). `frame-unused` nie występuje.
- Łańcuch `frame-hero`: `frame-hero → inst-card`. Łańcuch `frame-section`: `frame-section → frame-hero → inst-card`.

Raport: [impact-report.json](./impact-report.json).

## Próba negatywna — cykl przez slot wskazuje pełny łańcuch ID

Wejście: acykliczny łańcuch slotów `comp-cycle-card` → `comp-cycle-btn` → `comp-cycle-icon` (każdy slot `content`, `allowed_components` wskazuje następny). Dokument przechodzi `validateStrict`.

- `UpdateComponent` na `comp-cycle-icon` dodaje slot `content` z `allowed_components: [comp-cycle-card]`.
- `previewBatch` i `applyBatch` zwracają `VALIDATION`.
- Komunikat: `component cycle: comp-cycle-icon -> comp-cycle-card -> comp-cycle-btn -> comp-cycle-icon (edges: comp-cycle-icon -[slot 'content' allowed_components]-> comp-cycle-card; comp-cycle-card -[slot 'content' allowed_components]-> comp-cycle-btn; comp-cycle-btn -[slot 'content' allowed_components]-> comp-cycle-icon)`.
- `details.chain = ["comp-cycle-icon", "comp-cycle-card", "comp-cycle-btn", "comp-cycle-icon"]`.
- `revision` i dokument bez zmian (`document_unchanged: true`). Ikona nie dostaje slotu.

## Komendy i wyniki

```sh
DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# Test Files  2 passed (2)
# Tests  18 passed (18)
# w tym DS09 Odbiór i Próba negatywna oraz zapis impact-report.json

cargo test --locked --offline -p lh-core --lib components::tests::ds09
# 2 passed; 0 failed
# ds09_blocks_component_cycles_through_slots_and_nested_instances_with_full_chain
# ds09_icon_change_points_at_button_card_and_using_frames
```

## Ograniczenia i otwarte bramki

- Raport wpływu jest funkcją rdzenia i komendą walidującą sloty. Brak UI listy zależności (OPEN).
- Zależności komponentów liczą zagnieżdżone instancje szablonu i listy `allowed_components`. Zależności tokenów zostają w `documentDependencyGraph` i nie wchodzą do raportu wpływu ikony.
- Nadal obowiązuje limit jednego slotu treści na komponent (DS06).
- Wpis w GitHub #2 pozostaje OPEN (nie edytowano trackera).
