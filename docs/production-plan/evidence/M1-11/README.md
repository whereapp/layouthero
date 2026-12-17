# M1-11 — SDK/CLI lokalny wycinek pionowy (dowody)

Status: zrealizowano (z poprawkami review M1-11), bez commitu/pushu. Zmiany w zakresie M1-11 obejmują:
`benchmarks/native/cli`, warstwę plikową `read_document`/`write_document_atomic` (oraz powiązane testy) w `benchmarks/native/commands/src/lib.rs`, a także `docs/production-plan/evidence/M1-11`. Nie dotknięto: `benchmarks/native/adapter`, innych krate Rust, `apps/web`, trackera/PR, commitu ani pushu.

## Źródło zmiany

- `benchmarks/native/cli/Cargo.toml` — dodana jedna zależność: `lh-adapter = { path = "../adapter" }`
  (render przez natywny adapter; jedyna dozwolona nowa krawędź CLI).
- `Cargo.lock` — zachowane krawędzie workspace bez dodawania nowych zależności w poprawkach review.
- `benchmarks/native/commands/src/lib.rs` (wyłącznie warstwa plikowa i testy) — `write_document_atomic` używa unikalnego pliku tymczasowego `.lh-doc-<uuid>.tmp` (`create_new(true)` + `sync_all` + `rename`, ze sprzątaniem przy błędzie); `read_document` wymusza twardy limit `MAX_DOCUMENT_BYTES` na otwartym pliku (`metadata` + `take(MAX_DOCUMENT_BYTES + 1)`).
- `benchmarks/native/cli/src/main.rs` — interfejs CLI wraz z serializacją zapisu współpracujących procesów na stabilnym locku (`std::fs::File::lock()` na `<ścieżka>.lh.lock`), etapowaniem wszystkich wyjść `render` przed publikacją, odrzucaniem nadmiarowych argumentów (`init`/`inspect`/`undo`/`redo`) i duplikatu `expected` (`apply`), jednolitym `LIMIT_EXCEEDED` oraz `NOT_FOUND` dla brakującego dokumentu bez zmiany wariantów `CommandError` SDK.
- `benchmarks/native/cli/src/lib.rs` — bez zmian (re-exportuje `lh_commands`, bez drugiego serwisu komend).
- `benchmarks/native/cli/tests/` — testy rzeczywistej binarki: `apply.rs`, `apply_dry_run.rs`, `init_inspect.rs`, `path_security.rs`, `render.rs`.

## Zrealizowany zakres (M1-11, acceptance z BACKLOG.md + poprawki review)

| Kryterium | Status | Jak zrealizowano |
|---|---|---|
| `init` | zrobione | `lh-cli init <path>` tworzy pusty dokument v1 pod blokadą dokumentu, odrzuca nadmiarowe argumenty (`INVALID_INPUT`) i nadpisanie bez `--overwrite` |
| `inspect` | zrobione | `lh-cli inspect <path>` czyta i waliduje dokument, odrzuca nadmiarowe argumenty (`INVALID_INPUT`), brakujący plik zwraca `NOT_FOUND` |
| `apply` z prawdziwym wsadem komend | zrobione | `lh-cli apply <path> --batch <plik.json>` serializuje read-check-write przez `File::lock()`, odrzuca duplikat `expected` (`INVALID_INPUT`) i stosuje wsad przez `lh_commands::DocumentStore` |
| `dry-run` bez zapisu | zrobione | `--dry-run` wywołuje `preview_batch` (podgląd, diff, szacowana rewizja) i **nie zapisuje** pliku |
| `render` tym samym natywnym adapterem | zrobione | `lh-cli render <path> --width W --height H [--png] [--rgba] [--scene]` przez `lh_adapter::ProjectionSession::open_wire`, z preflightem i etapowaniem wszystkich wyjść przed publikacją |
| Wyjście JSON (machine-readable) | zrobione | `--json` emituje obiekty `{"ok":true,...}` na stdout |
| Błędy JSON (machine-readable) | zrobione | Każda porażka emituje `{"ok":false,"error":{"code":"...","message":"..."}}` na stderr, kod wyjścia 1; jednolite `LIMIT_EXCEEDED` dla `Oversized` i `DepthExceeded`, `NOT_FOUND` dla brakujących dokumentów/wsadów |
| Brak konta / offline | zrobione | Brak sieci, brak konta, lokalny system plików; `lh-cli` to binarka natywna (Rust), bez Node/Chromium |
| Izolacja względem roota | zrobione | `--root DIR` ogranicza wszystkie ścieżki wejścia/wyjścia do kanonicznego katalogu głównego; próba wyjścia poza root (łącznie z `..`) odrzucana (`NOT_FOUND`) |
| Ochrona przed nadpisaniem | zrobione | Nowa zawartość (`init`, `--png/--rgba/--scene`) odrzuca istniejący plik chyba że `--overwrite` |
| Współbieżność CLI i zapis atomowy | zrobione | Współpracujące procesy `lh-cli` (`init`, `apply` bez `--dry-run`, `undo`, `redo`) serializują read-check-write na nieusuwanym lockfile `<doc>.lh.lock` (`std::fs::File::lock()`); `write_document_atomic` używa unikalnych plików `.lh-doc-<uuid>.tmp` |
| Testy rzeczywistej binarki + dowody | zrobione | 31 testów `lh-cli` + 20 testów `lh-commands` (wszystkie zielone offline `--locked`), `cargo clippy` i `cargo fmt` czyste dla kodu CLI i `lh-commands` |

## Współbieżność, zapis atomowy i jawne ograniczenia

- **Serializacja współpracujących procesów CLI**: komendy mutujące `lh-cli` (`init`, `apply` bez `--dry-run`, `undo`, `redo`) przejmują wyłączną blokadę `std::fs::File::lock()` na stabilnym pliku pomocniczym `<kanoniczny_dokument>.lh.lock`. Plik blokady nie jest usuwany przy zwalnianiu, aby oczekujące procesy nie przejmowały blokady na odpiętym i-węźle podczas gdy nowy proces tworzy kolejny plik blokady.
- **Brak ochrony przed obcymi procesami**: blokada ma charakter doradczy (cooperative) i chroni wyłącznie współpracujące wywołania `lh-cli`. Niezależne obce procesy modyfikujące ten sam plik dokumentu bezpośrednio (bez locka `<doc>.lh.lock`) nie są blokowane.
- **Etapowanie wyjść `render`**: przed publikacją któregokolwiek pliku docelowego `render` weryfikuje preflight (odrębne ścieżki, brak katalogów, `--overwrite`), generuje wszystkie żądane payloady i zapisuje z `sync_all` do unikalnych plików tymczasowych `.lh-output-<uuid>`. Błędy preflight lub etapowania sprzątają pliki tymczasowe i nie tworzą częściowych wyjść. **Ważne ograniczenie**: po rozpoczęciu publikacji commit wieloplikowy (`--png`/`--rgba`/`--scene`) nie jest atomowy między osobnymi plikami docelowymi (system plików nie udostępnia atomowego `rename` dla wielu ścieżek jednocześnie).

## Kody błędów (zgodnie z TECHNICAL.md)

`INVALID_INPUT`, `NOT_FOUND`, `FORBIDDEN`, `LOCKED`, `REVISION_CONFLICT`, `UNSUPPORTED`, `LIMIT_EXCEEDED`, `IO_FAILURE`.
Przykład błędu (nadpisanie bez `--overwrite`):

```json
{"ok":false,"error":{"code":"IO_FAILURE","message":"file already exists, pass --overwrite to replace: /tmp/kilo/m11smoke/out.png"}}
```

## Przykłady wyjść (z rzeczywistego uruchomienia binarki)

init:
```json
{"init":{"path":"/tmp/kilo/m11smoke/doc.json","revision":1},"ok":true}
```

inspect:
```json
{"inspect":{"document_id":"6e914e8a-...","pages":[{"id":"348a8be4-...","name":"Page 1","nodes":1,"roots":1}],"path":".../doc.json","project_id":"9ea3fbd4-...","revision":1,"title":"Untitled"},"ok":true}
```

apply dry-run (bez zapisu, rewizja pozostaje 1):
```json
{"apply":{"dry_run":true,"path":".../doc.json","preview":{"base_revision":1,"changed_ids":["62ef75f9-..."],"diff":{"added_ids":[],"modified_ids":["62ef75f9-..."],"removed_ids":[]},"revision":2,"valid":true}},"ok":true}
```

apply (zapis, rewizja 2):
```
applied revision=2 changed=1 undo_ref=Some(1)
```

render (PNG/RGBA/scene, poprawny sygnator PNG `89 50 4e 47 ...`):
```json
{"ok":true,"render":{"height":120,"path":".../doc.json","png":"out.png","revision":2,"rgba":"out.rgba","scene":"out.scene.json","width":160}}
```

## Interfejs CLI

```
lh-cli [--root DIR] [--json] [--overwrite] <init|inspect|apply|render|undo|redo> ...

init   <path>
inspect <path>
apply  <path> [rewizja] [--expected N] [--batch FILE] [--dry-run]
render <path> --width N --height M [--png FILE] [--rgba FILE] [--scene FILE]
undo   <path>
redo   <path>
```

`--root` — katalog izolacji (wszystkie ścieżki muszą leżeć w jego obrębie; pominięcie = brak ograniczenia, dla zgodności ze starszymi wywołaniami).
`--json` — machine-readable stdout.
`--overwrite` — zezwala na nadpisanie istniejącego pliku wyjściowego.

## Wyniki testów

```
cargo test --locked -p lh-commands -p lh-cli --offline
lh-cli lib: 6 zaliczonych (apply_batch_increments_revision, idempotent_replay_returns_cached,
  stale_expected_revision_conflicts, disk_roundtrip_enforces_strict_validation,
  undo_redo_restores_as_new_revisions, write_failure_reported_on_unwritable_path)
lh-cli tests/apply.rs: 1 zaliczony (zgodność legacy apply)
lh-cli tests/apply_dry_run.rs: 7 zaliczonych (legacy apply, dry-run bez zapisu, wsad JSON,
  odrzucenie nieprawidłowego wsadu, odrzucenie duplikatu expected, jednolite LIMIT_EXCEEDED,
  współbieżny apply dwóch procesów z tym samym expected: 1 sukces + 1 REVISION_CONFLICT)
lh-cli tests/init_inspect.rs: 6 zaliczonych (init/inspect JSON, ochrona przed nadpisaniem,
  izolacja roota, brakujący plik/wsad jako NOT_FOUND, odrzucenie nadmiarowych argumentów)
lh-cli tests/path_security.rs: 6 zaliczonych (ścieżki uciekające poza root, init poza root,
  batch spoza root, nieznana komenda -> exit 2, brak komendy --json, ochrona wejścia render)
lh-cli tests/render.rs: 5 zaliczonych (PNG/RGBA/scene, odrzucenie ułamkowego i za dużego viewportu,
  ochrona przed nadpisaniem, błędy preflight i etapowania bez częściowych wyjść)
lh-commands lib: 20 zaliczonych (w tym read_document_enforces_hard_byte_limit,
  write_document_atomic_cleans_unique_temp_on_rename_failure,
  write_document_atomic_concurrent_writers_do_not_corrupt_or_leak_temps)
Łącznie: 31 testów lh-cli + 20 testów lh-commands = 51 zaliczonych, 0 nieudanych.
cargo clippy --locked -p lh-cli -p lh-commands --all-targets --offline: brak ostrzeżeń dla lh-cli i lh-commands.
cargo fmt --check -p lh-cli -p lh-commands: czysto.
```

## Luki / poza zakresem M1-11 (świadomie niezrobione)

- Historia undo/redo nie jest utrwalana między procesami (in-memory per proces; zgodnie ze spike'iem N0-04/M1-06, cross-process history to zakres późniejszy; brak placeholderów SDK).
- Nie wytwarzano drugiego serwisu komend — CLI re-exportuje wyłącznie `lh_commands` (brak duplikacji logiki walidacji/transakcji, bez łamania wariantów `CommandError` SDK).
- Render pokrywa tylko podzbiór prostokątów M1-04 (frame/rect/group, bez tekstu, elipsy, obrotu, assetów, komponentów, tokenów — z jawną diagnostyką `UNSUPPORTED_*`), zgodnie z adapterem M1-04, którego nie modyfikowano.
- Nie dotknięto `benchmarks/native/adapter`, `apps/web`, trackera/PR; nie wykonano commitu ani pusha.
- Sieć: nie używana na żadnej ścieżce (domyślna ścieżka offline).

## Kroki reprodukcji

Z katalogu repozytorium (`layouthero`):

```bash
cargo fmt --check -p lh-cli -p lh-commands
cargo test --locked -p lh-commands -p lh-cli --offline
cargo clippy --locked -p lh-cli -p lh-commands --all-targets --offline
cargo build --locked -p lh-cli --offline
./target/debug/lh-cli --root <dir> --json init <dir>/doc.json
./target/debug/lh-cli --root <dir> --json inspect <dir>/doc.json
./target/debug/lh-cli --root <dir> --json apply <dir>/doc.json --dry-run
./target/debug/lh-cli --root <dir> --json render <dir>/doc.json --width 160 --height 120 --png <dir>/out.png
```

Wymaga `cargo` i zainstalowanych dependencji workspace (lockfile `--locked`, `--offline` po pierwszym budowie).
