# C1-03 — Atomowe edycje i kanoniczna trwałość

Dowód dla `C1-03` (zadania nadrzędne `M1-03` i `M1-06`) z [docs/competitive/backlog.json](../../backlog.json). Metryki: `K08`, `K13`.

Nie zmieniano źródeł CLI (`benchmarks/native/cli`) ani UI (`apps/web` poza istniejącym magazynem, którego nie trzeba było poprawiać). Binarka `lh-cli` i produkcyjny bundle przeglądarki są tymi powierzchniami, które ten przebieg uruchomił.

## Metoda hasza

Źródło: [docs/native-engine/DOCUMENT-COMMANDS.md](../../../native-engine/DOCUMENT-COMMANDS.md) — klucze map sortowane, tablice w porządku semantycznym, metadane utworzenia i aktualizacji osobno od hasza treści.

1. Dokument jest parsowany i walidowany (`lh_core::parse_and_validate_json` albo `fromJson` + `validateStrict`).
2. `semantic_snapshot_json` / `semanticSnapshotJson` zapisuje kanoniczny JSON: klucze obiektów w kolejności jednostek UTF-16, tablice bez przestawiania, bez zbędnych białych znaków. Pola całkowite zostają całkowite. Pola zmiennoprzecinkowe zachowują zapis zmiennoprzecinkowy (`0.0` nie staje się `0`), żeby ponowny odczyt nie zmieniał typu liczby w tokenach.
3. Z hasza wypadają wyłącznie `manifest.created_at` i `manifest.updated_at`.
4. Skrót to SHA-256 z bajtów UTF-8 tego JSON-a. Liczy go `target/debug/lh-snapshot`.

## Ta sama migawka

Jedna zmiana nazwy warstwy `Root` → `Canonical Hero` na fixture [fixture.json](fixture.json), wsad [batch-rename.json](batch-rename.json).

| Powierzchnia | Co faktycznie ruszyło | SHA-256 po zmianie |
|---|---|---|
| Natywne CLI | `target/debug/lh-cli apply` | `c5b3a5765cd0667aa6706a33171d13a453d0800d3fcd747571ef0d300c1d4b4e` |
| UI | Produkcyjny bundle Vite w Chromium `160.0.8195.19`, katalog `/tmp/lh-c1-03-browser`, inspektor warstwy i zapis do IndexedDB | ten sam skrót |

Skrót przed zmianą: `0b80b0b898a71c435d6bc11e245dd98fc07f7a186bf4879daaa90d16d8409fc8`.

TypeScriptowy `toJson` tego samego fixture, wczytany ponownie przez Rust, daje ten sam skrót semantyczny (`tsRustFixtureMatch: true` w [snapshot-hashes.json](snapshot-hashes.json)).

## Pozostałe przypadki

Szczegóły są w [recovery-suite.json](recovery-suite.json) i [summary.json](summary.json).

| Przypadek | CLI | Przeglądarka |
|---|---|---|
| Zła partia | `DeleteNode` nieistniejącego węzła i osobny plik, który nie jest JSON. Kod wyjścia 1, bez sygnału. Plik bez zmian. | `DocumentStore` w Chromium: `NODE_NOT_FOUND`, migawka bez zmian. |
| Stara rewizja | Drugi `apply --expected 1` po udanym zapisie: `REVISION_CONFLICT`, kod 1, bez sygnału. Plik zostaje przy rewizji 2. | Ten sam kod `REVISION_CONFLICT`, migawka bez zmian. |
| Dwa zapisy | Dwa procesy `lh-cli apply` z tą samą oczekiwaną rewizją: 1 sukces i 1 `REVISION_CONFLICT`. Skrót zwycięzcy jest skrótem pojedynczego apply. | Dwie karty produkcyjnego UI. Druga karta pokazuje „Konflikt kart…”. W IndexedDB zostaje zapis pierwszej karty (`Writer A`). |
| Undo / redo | `lh-cli undo` w nowym procesie kończy się kodem 1 i `INVALID_INPUT` / `nothing to undo`. To zwykłe zakończenie procesu, nie awaria. Plik się nie zmienia. Historia nie jest utrwalana między procesami. | W tej samej karcie UI cofnięcie przywraca nazwę `Root` jako nową rewizję, a ponowienie przywraca `Canonical Hero`. Treść bez numeru rewizji zgadza się z migawką sprzed zmiany i z migawką CLI. |

## Awaria a wstrzyknięty abort

To są dwa różne zakończenia.

**Prawdziwe zakończenie procesu.** `LH_DURABILITY_PROBE=hold:<faza>` zatrzymuje `lh-cli` przed `rename`. Rodzic wysyła `SIGKILL`. 100 rund, po 25 na fazy `after_create`, `after_write`, `after_sync` i `before_rename`. W każdej rundzie proces dostał sygnał `SIGKILL` (kod wyjścia pusty), a poprzednia kanoniczna migawka została odczytana bez uszkodzenia.

Osobno Chromium został zabity `SIGKILL` w trakcie otwartej transakcji IndexedDB. Po ponownym otwarciu profilu tytuł został `Durable`, rewizja dokumentu `1`. Transakcja przerwana śmiercią procesu nie weszła.

**Wstrzyknięty abort.** `LH_DURABILITY_PROBE=abort:<faza>` zwraca błąd w żywym procesie. Cztery fazy: kod wyjścia 1, brak sygnału, stderr zawiera `injected abort`, poprzedni plik bez zmian. W Chromium `transaction.abort()` w `onBeforeCommit` daje `TRANSACTION_ABORTED`, karta zostaje otwarta, tytuł zostaje `Injected`.

## Odtworzenie

Z katalogu `layouthero`:

```sh
cargo test --locked -p lh-core -p lh-commands --offline --lib
cargo build --locked -p lh-cli -p lh-core --offline
pnpm --filter @layouthero/core test
node docs/competitive/evidence/C1-03/run-c1-03.mjs
```

Przebieg przeglądarki używa Chromium z `CHROMIUM_PATH` albo najnowszego `chromium-*/chrome-linux64/chrome` w `~/.cache/ms-playwright`. Bundle UI powstaje w `/tmp/lh-c1-03-browser`, poza `apps/web/dist`.
