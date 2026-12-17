# C0-03 — Pilotaż na wspólnej ścieżce (snapshot przed mutacją)

**Przebieg bieżący:** `equal-input-path` (2026-12-17). Sześć zamrożonych scen pilotowych C0-02 przy 390px. Oba silniki dostały tę samą ścieżkę root→wybrany węzeł tekstowy: `children` obcięte do następcy na ścieżce, `parent_id` bez zmian. Przed pierwszym `rename` porównane zostały trzy snapshoty: oczekiwana struktura z fixture, odczyt `DocumentStore::current` oraz odczyt `SceneGraph.getNode`.

**Pliki historyczne zostają.** `pilot-raw-*`, `equitable-projection-*`, `rename-*`, `harness-*`, `native_*`, `openpencil_results.json` i `comparison_summary.csv` są wcześniejszymi próbkami. Przebieg `equitable-projection` zapisywał po stronie OpenPencil `name`, `parent_id`, `children`, geometrię i `text` skopiowane z fixture, a Rust ładował pełne `page.nodes`. To był zapis deklaracji, a nie porównanie odczytów.

## Sceny

Każdy plik ma SHA-256 i rozmiar zgodne z `fixtures-manifest.json`. Niezgodność przerywa przebieg. Node sprawdza plik cztery razy na scenę (odczyt, tuż przed Rust, tuż przed OpenPencil, po obu przebiegach). Rust sprawdza hash i rozmiar trzy razy: przy odczycie treści, przed pętlą rename i po ostatnim rename (`sha256sum` + rozmiar pliku).

Węzeł tekstowy to ten, którego ID zawiera `title`. Ścieżka idzie po `parent_id` w górę do roota. Każdy rodzic musi wymieniać dziecko w `children`. Po obcięciu zostaje tylko następca na ścieżce; liść ma pustą listę. `parent_id` roota zostaje `null`.

| Brief | Stan | Strona | Root | Hash i rozmiar | Ścieżka / pełne `page.nodes` | Węzły |
|---|---|---|---|---|---:|---|
| F01-1 | invite:pending | Invite Pending | F01-1-invite-pending-root | true, 10475 B | 2 / 13 | frame → text |
| F02-1 | catalog:default | Product Catalog | F02-1-catalog-default-root | true, 34173 B | 3 / 48 | frame → frame → text |
| F03-1 | today:empty | Today Empty | F03-1-today-empty-root | true, 8372 B | 3 / 10 | frame → frame → text |
| F04-1 | inventory:default | Inventory Default | F04-1-inventory-default-root | true, 39211 B | 3 / 56 | frame → frame → text |
| F05-1 | courses:default | Courses Default | F05-1-courses-default-root | true, 24510 B | 3 / 34 | frame → frame → text |
| F06-1 | home:default | Home | F06-1-home-default-root | true, 27393 B | 3 / 39 | frame → hero frame → text |

`DocumentStore` dostaje wyłącznie węzły tej ścieżki (`loaded_node_count` < `fixture_node_count` na każdej scenie). OpenPencil tworzy te same ID przez `createNodeWithId`, z `parentId` równym stabilnemu `parent_id`.

## Wspólna asercja

Pola: `id`, `kind`, `name`, `parent_id`, kolejność `children`, geometria `x`, `y`, `width`, `height`, `rotation`.

Pole `text` jest wyłączone ze wspólnej asercji. `lh_core::Node` go nie ma (`text_field_in_node_model: false`). OpenPencil trzyma treść osobno; wartości są zapisane w `text_observed_not_asserted` i nie wchodzą do porównania. Przykład F01: fixture i OpenPencil mają `"Welcome to Team Workspace"`, Rust tego pola nie ma.

Źródła snapshotu, oba sprzed mutacji:

- oczekiwana struktura — projekcja ścieżki z fixture;
- LayoutHero — `DocumentStore::current` po `DocumentStore::new`, przed `apply_batch`;
- OpenPencil — `SceneGraph.getNode` i `childIds` po `createNodeWithId`, przed `updateNode`.

Na każdej scenie trzy pary (oczekiwane–Rust, oczekiwane–OpenPencil, Rust–OpenPencil) mają `ok: true`. Geometria jest wartością z fixture, także tam, gdzie fixture ma wysokość 0 (root F01-1: `width` 390, `height` 0).

## Odczyt i rename

Na każdej scenie: 25 rozgrzewek i 200 próbek. Nazwa węzła tekstowego przełącza się między nazwą z `DocumentStore` / fixture a `zaktualizowana nazwa`, potem jeden rename na `pilot:<brief>:<stan> zaktualizowana`. Po każdym rename odczyt jest twardy: ID, `name`, `parent_id`, kolejność `children` i geometria. Rozjazd przerywa proces. Rust kończy z rewizją 227 (start 1 oraz 226 udanych `apply_batch`: 25 + 200 + 1).

| Brief | Native p50/p95 (ms) | OpenPencil p50/p95 (ms) | Próbki | Nazwa początkowa | IDy i name |
|---|---:|---:|---:|---|---|
| F01-1 | 0.004 / 0.006 | 0.006 / 0.008 | 200 / 200 | F01-1-invite-pending-title | zachowane |
| F02-1 | 0.005 / 0.005 | 0.007 / 0.007 | 200 / 200 | F02-1-catalog-default-title | zachowane |
| F03-1 | 0.005 / 0.007 | 0.006 / 0.007 | 200 / 200 | F03-1-today-empty-title | zachowane |
| F04-1 | 0.005 / 0.006 | 0.006 / 0.009 | 200 / 200 | F04-1-inventory-default-title | zachowane |
| F05-1 | 0.005 / 0.007 | 0.006 / 0.007 | 200 / 200 | F05-1-courses-default-title | zachowane |
| F06-1 | 0.005 / 0.007 | 0.005 / 0.007 | 200 / 200 | F06-1-home-default-hero-title | zachowane |

Percentyle to najbliższa ranga. Opisują czas wywołania w tym środowisku, razem z odczytem węzła, bez renderu i bez zapisu fixture.

## Koszt transakcyjny

Wejście ścieżki i efekt na `name` są te same. Praca wewnątrz mierzonego wywołania jest inna.

LayoutHero `apply_batch`: sprawdzenie `expected_revision`, klon dokumentu, `UpdateNode` z `NodePatch.name`, walidacja dokumentu, odłożenie poprzedniego dokumentu na stos undo, podniesienie rewizji, potem odczyt węzła po `Id`.

OpenPencil `updateNode`: zapis `name` w węźle grafu i `getNode`. Ta powierzchnia `SceneGraph` nie prowadzi rewizji, klonu dokumentu, walidacji drzewa ani stosu undo.

Percentyle zostają przy swoich wywołaniach. Przebieg nie wylicza mnożnika i nie ustawia rankingu silników.

## Negatywna walidacja rodzica i geometrii

Na każdej scenie, na rzeczywistym oczekiwanym snapshocie ścieżki, komparator dostaje dwie osobne kopie:

- węzeł o indeksie 1 ma `parent_id` ustawione na `celowo-zly-rodzic`;
- węzeł o indeksie 0 ma `x` zwiększone o 13 i `width` zwiększone o 5.

Komparator zwraca `ok: false` i problemy zawierające `parent_id` oraz `x` / `width`. Brak któregoś z tych trafień przerywa przebieg. Dla F01 zapisane problemy to:

- `[1] parent_id: oczekiwane="F01-1-invite-pending-root" zly-rodzic="celowo-zly-rodzic"`
- `[0] x: oczekiwane=0 zla-geometria=13`
- `[0] width: oczekiwane=390 zla-geometria=395`

Identyczna para snapshotów na tej samej ścieżce przechodzi. Pozostałe briefy mają analogiczne trafienia w swoich plikach `equal-input-path-*.json` (`negative_validation`).

## Różnice semantyki zapisane przy wyniku

- LayoutHero `Id` jest nieprzezroczyste (niepuste, do 128 znaków). OpenPencil przypina string przez `createNodeWithId`.
- LayoutHero `name` jest jedynym polem tekstopochodnym węzła w tej warstwie. OpenPencil rozdziela etykietę `name` i treść `text`.
- LayoutHero odrzuca partię ze starą rewizją i waliduje dokument (unikalne ID, głębokość ≤ 64). OpenPencil `SceneGraph` nie ma modelu konkurencyjnej rewizji.
- LayoutHero składa mutację atomowo i trzyma historię undo/redo. OpenPencil zapisuje zmianę od razu w grafie.

Poza wspólną asercją zostają też `visible` / `locked` oraz operacje `CreateNode`, `MoveNode` i `DeleteNode`.

## Zakres tego przebiegu

Zmierzone jest `rename` i odczyt właściwości `name` na wspólnej ścieżce sześciu scen pilotowych przy 390px. Surowe próbki: `equal-input-path-F01-1_invite-pending_390px.json` … `equal-input-path-F06-1_home-default_390px.json` oraz `equal-input-path-results.json`.

Poza tym przebiegiem zostają pozostałe stany i szerokości, briefy stand-in oraz przejście całego onboardingu (zaproszenia, akcje flow, walidacja formularzy, układ, render). Materiał syntetyczny `harness-*` / `native_*` / `openpencil_results.json` zostaje osobno.

## Odtworzenie

Z katalogu głównego repozytorium, z zależnościami OpenPencil i ciepłą pamięcią Cargo:

```bash
npm ci --prefix benchmarks/m0/openpencil --ignore-scripts --no-audit --no-fund
node docs/competitive/evidence/C0-03/run-c0-03-pilot.mjs
```

`run-rename-native.sh` buduje slice w `mktemp -d` i kasuje ten katalog po wyjściu. Główny `Cargo.toml` repozytorium nie jest edytowany. Ostrzeżenia o nieużywanych zależnościach workspace pochodzą z tej tymczasowej kopii manifestu (zawężone `members`).

Przebieg wykonany lokalnie, kodem wyjścia 0, 2026-12-17. Bez commita, PR, push, trackera i subagentów.
