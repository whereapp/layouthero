# DS03 — Wymiana tokenów

**Karta:** `DS03` (M2-03, P1, wymaga DS01). **Base SHA:** `65236f3`. **Data:** 2026-12-19.

## Profil wymiany

Profil `layouthero.tokens.exchange` wersja `1` (`tokenExchangeProfile()` w `packages/core/src/dtcg.ts`):

- format: DTCG-compatible JSON (`$type`, `$value`, `$extensions`);
- grupy: zagnieżdżone ścieżki oddzielone `.` (np. `component.card.gap`);
- aliasy: referencje `{grupa.token}` (DTCG) oraz metadane `com.layouthero.alias` dla zachowania fallbacku aliasu przy tokenach z trybami;
- mapowanie jednostek: `px = 1`, `rem = 16 px`; jednostki czasu (`ms`, `s`) odrzucane;
- rozszerzenia nieznane: `unknown_extensions: "preserve" | "abort"`.

## Co zmieniono

- `packages/core/src/dtcg.ts`
  - `exportTokenExchangePackage(document, { theme })` → paczka z `profile`, `version`, `source`, `theme`, `profile_definition`, `dtcg`, `stats` (`token_count`, `alias_count`, `groups`, `tiers`) i `warnings`.
  - `importTokenExchangePackage(raw, options)` → walidacja profilu/wersji, import tokenów przez `importTokensFromDtcg`.
  - Eksport zachowuje `tier`, aliasy i nieznane `token.extensions` pod `$extensions`; import zachowuje nieznane `$extensions` na tokenie (`EXTENSION_PRESERVED`) lub przerywa z `LOSS_REPORT` i pustą listą tokenów (`unknown_extensions: "abort"` / `strict_loss_report: true`). Rozszerzenia grupowe raportuje jako `EXTENSION_LOSS` (abort → `LOSS_REPORT`).
  - `UNIT_MAPPED` raportuje mapowanie `rem -> px (factor 16)` dla wymiarów i typografii.
- `packages/core/src/index.ts`: `Token.extensions` w walidacji kanonicznej i moście Rust.
- `benchmarks/native/core/src/dtcg.rs`: import DTCG `px`/`rem` oraz odrzucenie `ms`/`s` z komunikatem o jednostce czasu.

## Odbiór — przeniesienie biblioteki z aliasami między dwoma projektami

Wejście: projekt A (`proj-ds` / `doc-ds`) z 7 tokenami: `palette.indigo` (base), `semantic.accent` (semantic, alias + tryby Light/Dark), `space.base` (`1rem`), `semantic.gap` (alias), `component.card.gap` (alias 2. poziomu), `type.body`, `radius.card` (`{ value: 8, unit: "px" }`).

- Eksport paczki A: [project-a-package.json](./project-a-package.json) (`token_count: 7`, `alias_count: 3`, grupy `component, palette, radius, semantic, space, type`, `tiers: { base: 3, semantic: 3, component: 1 }`).
- Import do pustego projektu B (`proj-b` / `doc-b`) przez `CreateToken` w `DocumentStore.applyBatch` — `apply_ok: true`, 0 błędów importu.
- Ponowny eksport B: [project-b-package.json](./project-b-package.json) — te same `token_count`, `alias_count`, `tiers`, `groups`; `source.project_id: "proj-b"`.
- Porównanie wartości i łańcuchów aliasów w Light i Dark: [values-diff.json](./values-diff.json) — `compared_rows: 12`, `equal_rows: 12`, 0 różnic. Przykłady: `component.card.gap` = 16 px (oba projekty, ścieżka 3 ID), `semantic.accent` Dark = `#b2a9ff` (oba projekty).

## Próba negatywna — nieznane rozszerzenia

Wejście: token `color.brand` z `$extensions`: `com.layouthero` + `com.acme { chart: 1, note: "keep-me" }` + `com.other { enabled: true }`.

- Tryb `preserve` (domyślny): 2 ostrzeżenia `EXTENSION_PRESERVED`, `token.extensions` zawiera oba rozszerzenia, ponowny eksport DTCG przywraca je pod `$extensions` razem z `com.layouthero`.
- Tryb `abort` (`unknown_extensions: "abort"`): `tokens: []`, 2 błędy `LOSS_REPORT` ze ścieżką `color.brand` i nazwami `com.acme` / `com.other` (brak częściowego importu).
- `strict_loss_report: true` przerywa też na nieobsługiwanym `$type: "shadow"` (`LOSS_REPORT`, `fx.elevation`) zamiast importować część.
- Rozszerzenie grupowe `palette.$extensions`: w `preserve` → `EXTENSION_LOSS` (nie da się przypisać do tokenu), w `abort` → `LOSS_REPORT`.
- Nieznany profil/wersja paczki: `UNSUPPORTED_PROFILE` / `UNSUPPORTED_VERSION`.
- Mapowanie jednostek: `space.sm = "0.5rem"` → `8`, ostrzeżenie `UNIT_MAPPED` (`rem -> px (factor 16)`).

## Komendy i wyniki

```sh
pnpm --filter @layouthero/core exec vitest run src/ds-tokens.test.ts src/tokens.test.ts src/ds-evidence.test.ts
# 3 files passed, 18 tests passed (DS03: 2 testy + paczki/diff w ds-evidence)

DS_EVIDENCE_DIR="$PWD/docs/production-plan/evidence" pnpm --filter @layouthero/core exec vitest run src/ds-evidence.test.ts
# 4 passed; wygenerowano project-a-package.json, project-b-package.json, values-diff.json

cargo test -p lh-core --locked --offline
# 38 passed; 0 failed
```

## Ograniczenia i otwarte bramki

- Pakiet wymiany jest API rdzenia (`exportTokenExchangePackage` / `importTokenExchangePackage`); panel `LibraryPanel` nadal używa bezpośrednio DTCG eksport/import i nie ma przełącznika polityki nieznanych rozszerzeń ani porównania dwóch paczek. UI wymiany pozostaje OPEN.
- Zachowanie nieznanych rozszerzeń dotyczy poziomu tokenu i raportuje stratę rozszerzeń grupowych; pełne zachowanie dowolnych konstrukcji DTCG spoza podzbioru nie jest deklarowane.
- `rem` mapowane stałą 16 px; brak konfiguracji bazy.
- Wpis w GitHub #2 pozostaje OPEN (nie edytowano trackera).
