# DS08 — Instance swap

**Karta:** `DS08` (M2-04, P1, wymaga DS07). **Base SHA:** `343392c` (poprzedni commit `a4439ac`). **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/components.ts`
  - `planInstanceSwap(document, instanceNode, targetComponentId)` — czyste planowanie zamiany instancji na inny komponent:
    - mapuje wartości wariantów osi, które istnieją z tą samą wartością w komponencie docelowym; brak osi lub wartości trafia do `mismatches` i `dropped`, wynik wariantu jest walidowany (`validateVariantSelection`) z fallbackiem do domyślnych wartości celu;
    - mapuje nadpisania: właściwości typowe (`DS05`) po nazwie i typie, klucze `overrides_whitelist` po ścieżce, ścieżki zagnieżdżone (`DS07`) przez `validateOverrideEntry`; niezgodne klucze/wartości trafiają do `mismatches` i nie są przenoszone;
    - zwraca `diff` (komponent, wariant, nadpisania `from/to`), `preserved`, `dropped` i `requires_confirmation`.
- `packages/core/src/commands.ts`
  - Nowa operacja `SwapInstance { instance_id, target_component_id, confirm? }` w `Operation` i `applyOperation` (walidacja, undo/redo, stabilne ID).
  - Bez `confirm: true` przy niepustych `mismatches` operacja zwraca `INVALID_SWAP` z komunikatem `... drops incompatible state without confirmation: ...` i `details { mismatches, dropped, diff }`; dokument i `revision` bez zmian.
  - `confirm: true` zapisuje docelowy `component_ref`, zgodne nadpisania i wariant; instancja ze slot content nie może zostać zamieniona na komponent bez slotu (`SLOT_VIOLATION`).
  - Nowy kod `ERROR_CODES.INVALID_SWAP`.
- `packages/core/src/ds-components.fixture.ts`, `ds-components.test.ts`, `ds-components-evidence.test.ts`.

## Odbiór — przełącz Button na Link, zachowaj podpis i wariant zgodny z typem

Wejście: instancja `inst-btn-swap` komponentu `Button` (`comp-btn`) z `variant { tone: "secondary", state: "default" }` i `overrides { label: "Open docs" }`. Cel: `Link` (`comp-link`) z tą samą właściwością `label` (text) i osiami `tone [primary, secondary]`, `state [default, disabled]`.

- `planInstanceSwap` → `requires_confirmation: false`, `mismatches: []`, `result_overrides = { label: "Open docs" }`, `result_variant = { tone: "secondary", state: "default" }`.
- `diff`: `component { from: comp-btn, to: comp-link }`, `variant from { tone: "secondary", state: "default" } to { tone: "secondary", state: "default" }`, `overrides from { label: "Open docs" } to { label: "Open docs" }`.
- `SwapInstance` (bez `confirm`) → OK; instancja pozostaje `kind: "instance"`, `component_ref = comp-link`, `overrides = { label: "Open docs" }`, wariant zachowany.
- `resolveInstance` na `Link`: brak diagnostyk, `property_values.label = "Open docs"`, węzeł `link-label` ma `characters = "Open docs"`.
- `undo` przywraca `comp-btn` i nadpisania; `redo` ponownie daje `comp-link`.
- Plan jest czysty: dokument przed zatwierdzeniem identyczny z migawką.

Diff przed zatwierdzeniem: [swap-preview.json](./swap-preview.json).

## Próba negatywna — nie przenoś niezgodnego stanu bez potwierdzenia

Wejście: instancja Button z `overrides { label: "Open docs", showIcon: false }`; `Link` nie deklaruje właściwości `showIcon`.

- Plan: `requires_confirmation: true`, `mismatches: [{ field: "override.showIcon", from_value: false, reason: "override key 'showIcon' is not supported by component Link (comp-link) properties or overrides_whitelist" }]`, `result_overrides = { label: "Open docs" }`.
- `SwapInstance` bez `confirm` → `INVALID_SWAP`, komunikat `Swapping instance inst-btn-swap to component comp-link drops incompatible state without confirmation: override.showIcon: ...`; `details.mismatches` i `details.diff` (`from { label, showIcon }`, `to { label }`); `revision` i dokument bez zmian.
- `previewBatch` z `confirm: true` → `valid: true`, bez zapisu (`revision` bez zmian).
- `applyBatch` z `confirm: true` → OK; `component_ref = comp-link`, `overrides = { label: "Open docs" }`, `showIcon` usunięte.
- Dodatkowo niezgodny wariant: Button `{ tone: "secondary", state: "default" }` na Link bez osi `state` → `mismatches` zawiera `variant.state`, `requires_confirmation: true`, `result_variant = { tone: "secondary" }`.

## Komendy i wyniki

```sh
DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-components.test.ts src/ds-components-evidence.test.ts
# 2 files passed, 15 tests passed; wygenerowano docs/production-plan/evidence/DS08/swap-preview.json

pnpm --filter @layouthero/core run lint
# EXIT 0
```

## Ograniczenia i otwarte bramki

- Operacja `SwapInstance` istnieje w TypeScript `DocumentStore`/`applyBatch`; crate `lh-commands` (Rust) nie ma jeszcze odpowiednika operacji — dokument po zamianie jest w pełni zgodny ze schematem i renderuje się przez `lh-adapter` (parytet `resolve_instance`), ale natywna komenda CLI pozostaje OPEN.
- Mapowanie pól między komponentami działa po nazwie właściwości / kluczu whitelisty / ścieżce zagnieżdżonej; brak mapowania po znaczeniu semantycznym różnych nazw (np. `label` → `caption`) — OPEN.
- Brak UI przycisku „Zamień instancję” i okna potwierdzenia z diffem; UI pozostaje OPEN.
- Wpis w GitHub #2 pozostaje OPEN.
