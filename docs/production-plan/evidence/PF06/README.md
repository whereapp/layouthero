# PF06 — Przesyłanie zmian (incremental diff upload)

Karta: [PF06](../../v4/PF.md#pf06) · M5-04 · P1 · Alfa · wymaga PF04.

## Zakres

Zamiast pełnego dokumentu w każdej klatce, host wysyła rewizję + zmienione pola
węzłów. Rust: eksport `lh_patch` i `ProjectionSession::patch` — sesja przechowuje
kanoniczny dokument, nakłada diff na **klon**, waliduje (`validate_strict`
przez `build_projection`) i dopiero podmienia żywą sesję; odrzucony patch
zachowuje ostatnią poprawną treść. Obsługiwane pola: `geometry`, `paint`,
`visible`, `locked`, `name`, `text`, `size_mode`, `min`, `max`, `layout`.
Zmiana strukturalna lub pole spoza podzbioru → pełna synchronizacja po stronie
hosta. TS: `sync.ts` (`diffDocuments`, `RendererSync`) liczy diff poziom pól
między snapshotami z API komend i wybiera full/patch; nie mutuje dokumentu.

## Odbiór

Przesunięcie jednego z 5000 elementów, porównanie bajtów i wyniku z pełnym
snapshotem (`src/pipeline.test.ts`, „moves one of 5000 elements…”):

- 5000 prostokątów, `DocumentStore.applyBatch` (`UpdateNode`, geometria +5,+7)
  przesuwa `n-2500` przez walidowane API komend (jedna operacja, rewizja +1).
- `RendererSync.sync`: pierwszy `mode:"full"`, drugi `mode:"patch"`.
- `second.bytesSent < first.bytesSent / 10` (diff znacznie mniejszy niż pełny
  dokument 5000 węzłów).
- RGBA patcha == RGBA pełnego snapshotu przesuniętego dokumentu (SHA-256),
  `layoutContentHash` i `revision` identyczne.

Rust (native): `pf06_patch_matches_full_snapshot_and_bumps_revision` —
patch geometrii == pełna projekcja (RGBA + hash), rewizja 1→2.

## Próba negatywna

Brakujący/błędny numer rewizji wymusza pełną synchronizację:

- `lh_patch` z `baseRevision` niezgodnym z sesją → błąd `REVISION_MISMATCH`,
  sesja bez zmian (RGBA i rewizja zachowane). Test TS:
  `renderer.patchFrame({baseRevision:99,…})` rzuca `/REVISION_MISMATCH/`.
  Test Rust: `pf06_revision_mismatch_rejected_and_session_unchanged`.
- Diff strukturalny (dodany węzeł) → `diffDocuments(...).structural === true`
  → `RendererSync` wykonuje pełny sync.
- Pole nieobsługiwane (`asset_ref`) → `UNSUPPORTED_PATCH_FIELD`, sesja bez zmian
  (`pf06_unsupported_patch_field_rejected`).

## Kroki reprodukcji i rzeczywiste wyniki

Host: jak PF04. Bazowe SHA `65236f3`.

```bash
cargo test --locked -p lh-adapter --offline pf06_patch
pnpm --filter @layouthero/renderer exec vitest run src/pipeline.test.ts
```

- Rust `pf06_patch`: `5 passed; 0 failed` (w tym PF07 unknown-extent).
- TS `src/pipeline.test.ts`: `8 passed (8)` (w tym 2 testy PF06).

Wejście: 5000 węzłów (siatka 100 kolumn), 1200×700; ruch jednego węzła.
Oczekiwano: mniej bajtów, wynik zgodny z pełnym snapshotem, full sync przy
błędnej rewizji. Wynik zgodny.

## Ograniczenia i otwarte bramki

- Patch obsługuje zmiany pól istniejących węzłów; dodanie/usunięcie/zmiana
  rodzica/kolejności dzieci, tokenów, komponentów → pełny sync (świadome).
- Ślad komunikatów (rzeczywiste bajty full vs patch) jest potwierdzony
  nierównością w teście; osobny zrzut śladu na urządzeniu — OPEN.
- `RendererSync` przy braku zmian pól nadal wysyła pełny snapshot, aby
  wyrównać rewizję sesji z dokumentem (konserwatywne, nie optymalne).