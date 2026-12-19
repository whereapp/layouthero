# DS07 — Zagnieżdżone instancje

**Karta:** `DS07` (M2-04, P1, wymaga DS05). **Base SHA:** `343392c` (poprzedni commit `d5c614d`). **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/components.ts`
  - `resolveNestedOverridePath(component, key, components)`: adresuje nadpisania ścieżką stabilnych ID segmentów instancji (`card-btn-2/label`, `outer/inner/btn-label.text.characters`) zamiast nazw; zwraca łańcuch ID, komponent docelowy i końcowy klucz; rozróżnia błąd ścieżki osieroconej (`orphaned: true`) od błędu wartości/whitelisty.
  - `validateOverrideEntry(..., components?)`: obsługuje klucze zagnieżdżone; waliduje wartość względem właściwości lub whitelisty komponentu docelowego.
  - `resolveInstance`: klucze z `/` są walidowane ścieżką; brak segmentu, brak źródła instancji w segmencie lub brak węzła docelowego daje diagnostykę `orphaned_override` z pełnym kluczem i łańcuchem; błędny typ daje `invalid_override`.
  - `resolveNestedInstances(document, instanceNode, theme)`: rekurencyjnie rozwiązuje zagnieżdżone instancje z nadpisaniami przenoszonymi po ścieżce ID (`ResolvedNestedInstance { path, template_node_id, instance_id, property_values, resolved_nodes, nested, diagnostics }`), z ochroną przed cyklem (`component_cycle`).
  - Kody diagnostyk `orphaned_override` i `component_cycle` w `ComponentDiagnosticCode`.
- `packages/core/src/commands.ts`: `SetOverride` i `CreateInstance` przekazują `doc.components` do walidacji nadpisań (ścieżki zagnieżdżone przez istniejący, zwalidowany API z undo/redo).
- `benchmarks/native/core/src/components.rs`, `lib.rs`: parytet Rust — `OrphanedOverride`, `ComponentCycle`, `resolve_nested_override_path`, `validate_override_entry_with_components`, obsługa kluczy z `/` w `resolve_instance`.
- `benchmarks/native/commands/src/lib.rs`: `SetOverride` i `CreateInstance` używają `validate_override_entry_with_components`.
- `packages/core/src/ds-components.fixture.ts`, `ds-components.test.ts`, `ds-components-evidence.test.ts`.

## Odbiór — dwie karty z przyciskiem o tej samej nazwie, zmiana tylko drugiego

Wejście: komponent `CardWithButtons` (`comp-card-buttons`) z dwoma zagnieżdżonymi instancjami `Button`: `card-btn-1` i `card-btn-2`, obie z `name: "Button"`. Strona ma dwie instancje kart `inst-card-1`, `inst-card-2`.

- `SetOverride inst-card-2 card-btn-2/label = "Pay invoice"` → OK (przez `applyBatch`, `revision` rośnie, undo/redo działa).
- Wynik `resolveNestedInstances`:
  - `inst-card-1`: `card-btn-1` → `"Continue"`, `card-btn-2` → `"Continue"`.
  - `inst-card-2`: `card-btn-1` → `"Continue"`, `card-btn-2` → `"Pay invoice"` (`property_values.label = "Pay invoice"`).
- Dodatkowo ścieżka whitelisty `card-btn-1/btn-label.text.characters = "Confirm"` zmienia tylko pierwszy przycisk `inst-card-1`; `undo` (2×) przywraca `"Continue"`, `redo` (2×) przywraca oba nadpisania.
- Test potwierdza, że oba szablony mają tę samą nazwę `"Button"` i różne stabilne ID.

Raport z duplikatami nazw: [nested-tree-report.json](./nested-tree-report.json).

## Próba negatywna — po zmianie źródła osierocone nadpisanie

- Źródło: `SetOverride inst-card-2 card-btn-2/label = "Pay invoice"`, następnie `UpdateComponent comp-card-buttons` → `node_patches: [{ id: card-btn-2, patch: { component_ref: null } }]`.
- `resolveInstance(inst-card-2)` zwraca diagnostykę `orphaned_override`, `key: "card-btn-2/label"`, komunikat `nested override 'card-btn-2/label' path segment 'card-btn-2' is not an instance with a component source in component comp-card-buttons (chain: card-btn-2)`.
- `diagnoseDocumentComponents` zawiera tę samą diagnostykę `orphaned_override`.
- Druga karta `inst-card-1` bez diagnostyk; drugi przycisk nie jest stosowany.
- Błędny typ wartości zagnieżdżonej (`card-btn-2/label = 42`) → `INVALID_OVERRIDE` (`property 'label' expects text`), poprzednia poprawna wartość `"Valid"` pozostaje w dokumencie.

## Komendy i wyniki

```sh
DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# 2 files passed, 12 tests passed; wygenerowano docs/production-plan/evidence/DS07/nested-tree-report.json

cargo test --locked -p lh-core -p lh-commands --offline
# lh-commands: 27 passed; lh-core: 41 passed; 0 failed
# (w tym ds07_nested_override_uses_stable_ids_and_reports_orphans_after_source_change)

pnpm --filter @layouthero/core run lint
# EXIT 0
```

## Ograniczenia i otwarte bramki

- `resolveNestedInstances` jest funkcją rdzenia (model/API/diagnostyka); projekcja WASM nadal nie rozwija wizualnie zagnieżdżonych instancji drugiego poziomu (renderuje komponent nadrzędny; render zagnieżdżonej instancji w `projection.rs` pozostaje OPEN). Parytet Rust obejmuje walidację, diagnostykę i `resolve_instance`.
- Ścieżki zagnieżdżone obsługują właściwości typowe (`DS05`) i klucze z whitelisty; warianty zagnieżdżonej instancji nie mają osobnej ścieżki `variant` (OPEN).
- Brak UI edycji zagnieżdżonych nadpisań po ścieżce ID; UI inspektora pokazuje dotychczasowe płaskie nadpisania (OPEN).
- Wpis w GitHub #2 pozostaje OPEN.
