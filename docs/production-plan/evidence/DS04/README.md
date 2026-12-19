# DS04 — Scalanie kolekcji

**Karta:** `DS04` (M2-03, P1, wymaga DS03). **Base SHA:** `65236f3`. **Data:** 2026-12-19.

## Co zmieniono

- `packages/core/src/tokenMerge.ts` (eksport w `packages/core/src/index.ts`): `planTokenMerge({ base_tokens, incoming_tokens, base_document_id, incoming_label, suffix })` — czyste planowanie scalenia dwóch kolekcji:
  - to samo `id` i identyczna definicja → `identical_by_id` (brak operacji);
  - to samo `id` i inna definicja → konflikt `same_id_different_content` z listą różnic (`kind`, `value`, `alias`, `modes`, `tier`, `extensions`), wpis `id_conflict` / `blocked`, `has_blocking_conflicts: true`, brak operacji dla tego tokenu (nie nadpisuje bazy);
  - różne `id`, ta sama nazwa → konflikt `same_name_different_id` z różnicami i automatyczną zmianą nazwy przychodzącego tokenu na `<nazwa><suffix>` (unikalne, np. `primary-b`, `primary-b-2`), zachowując jego `id` i aliasy;
  - brak kolizji → `add`.
  - Plan zwraca `operations` (`CreateToken`), `entries`, `conflicts`, `id_map` oraz `has_blocking_conflicts`; nie modyfikuje dokumentu. Zastosowanie idzie przez `DocumentStore.applyBatch` (walidacja, undo/redo, stabilne ID).
- `packages/core/src/index.ts`: `export * from "./tokenMerge"`.

## Odbiór — scalenie dwóch kolekcji z nazwą `primary`

Wejście: kolekcja bazowa `{ id: tok-base-primary, name: "primary", value: #111111 }` + `semantic.primary` (alias) i węzeł powiązany `fill` z `tok-base-primary`; kolekcja przychodząca `{ id: tok-incoming-primary, name: "primary", value: #222222 }` + `semantic.incoming` (alias do przychodzącego `primary`).

- Konflikt nazwy (różne ID): `same_name_different_id`, `differences: ["value"]`, komunikat wskazuje `primary-b`.
- Plan: `tok-incoming-primary` → nazwa `primary-b` (to samo ID), akcja `create`; `semantic.incoming` → `add`; `has_blocking_conflicts: false`.
- Po `applyBatch`: oba tokeny istnieją (`primary` = `#111111`, `primary-b` = `#222222`), `validateStrict` OK; węzeł nadal wskazuje `tok-base-primary` i rozwiązuje `#111111`; `semantic.primary` nadal ma ścieżkę `[tok-base-semantic, tok-base-primary]`; alias przychodzący rozwiązuje `#222222`; `undo` przywraca 2 tokeny, `redo` 4.

Mapa ID i plan: [id-map.json](./id-map.json).

| Przychodzące ID | Nazwa wejściowa | Wynik | Finalne ID | Finalna nazwa |
|---|---|---|---|---|
| `tok-incoming-primary` | `primary` | `renamed_by_name_conflict` | `tok-incoming-primary` | `primary-b` |
| `tok-incoming-semantic` | `semantic.incoming` | `add` | `tok-incoming-semantic` | `semantic.incoming` |
| `tok-base-primary` (test planu) | `primary` | `identical_by_id` | `tok-base-primary` | `primary` |

## Próba negatywna — anulowanie nie zmienia odwołań

- Planowanie jest czyste: `JSON.stringify(doc)` przed planem i po planie identyczne.
- `previewBatch(plan.operations)` OK, następnie anulowanie (brak `applyBatch`): `revision` bez zmian, tokeny `[tok-base-primary:primary, tok-base-semantic:semantic.primary]`, `token_bindings.fill` nadal `tok-base-primary`, `resolveNodePaint` = `#111111`, ścieżka aliasu `[tok-base-semantic, tok-base-primary]`, cały dokument identyczny z migawką.
- Konflikt tego samego ID z inną wartością: `id_conflict` / `blocked`, `differences: ["value"]`, `operations: []`, `has_blocking_conflicts: true`; baza bez zmian.

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/ds-tokens.test.ts src/tokens.test.ts src/ds-evidence.test.ts
# 3 files passed, 18 tests passed (DS04: 2 testy + mapa ID w ds-evidence)

DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-evidence.test.ts
# 4 passed; wygenerowano id-map.json
```

## Ograniczenia i otwarte bramki

- Scalanie jest API rdzenia (`planTokenMerge` + operacje `CreateToken`); brak UI wyboru dwóch kolekcji i podglądu konfliktów. UI scalania pozostaje OPEN.
- Strategia dla konfliktu tego samego ID to domyślnie blokada wpisu (bez nadpisywania); automatyczne rozstrzyganie (keep base / replace / re-ID) nie jest zaimplementowane.
- Scalanie dotyczy tokenów dokumentu; scalanie komponentów i węzłów poza zakresem karty.
- Wpis w GitHub #2 pozostaje OPEN (nie edytowano trackera).
