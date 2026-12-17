# Raport — C0-02 i C0-03 (status, ograniczenia, kolejne kroki)

## C0-02 — serializacja drzewa sceny + weryfikacja hashów (ukończone)

### Co zostało zrobione
- `generate_fixtures.py` teraz emituje pełne drzewa `root_node` w JSON (płaskie węzły kompatybilne z `lh_core`: `parent_id`, `children`, `orderedRootIds`, `nodes` na stronę) zamiast tylko metadanych strony.
- 36 stron pilotowych serializuje drzewo; strony holdout (standin) pozostają header-only (bez drzewa).
- `dataRevision: 2` dodane do metadanych fixture.
- Wygenerowano 576 fixture (144 pilot z drzewem, 432 holdout header-only); odbudowano `fixtures-manifest.json`, `corpus-manifest.json`, `oracle.json` z nowymi hashami.
- `validate_hashes.py` rozszerzone o krok 7 (`verify_fixture_file_hashes`) i krok 8 (`verify_pilot_tree_integrity`):
  - dopasowanie hashów zbiorczych — OK,
  - 576 hashów per-plik — OK,
  - integralność drzewa: 144/144 pilot + 432 holdout — OK.
- Naprawione duplikaty ID: `skel-row` (~846), `conj-row` (~1046), `q-row` (~1093); `stat` (~1117) i `bar` (~1133) z indeksowanymi ID (`stat-{i}`, `detail-row-{1..5}`, `skel-{i}-{1..4}`).

### Hashy (referencyjne)
- `fixturesSha256`: `0dd77e71a6222616bf59ec7c983db999b0ef1437d692e7df1eeb9118a416667f`
- `corpusManifestSha256`: `96d5bd1446ac984c48e09fc59ab79d500243aaa4bafbb3c9912aabcad925f5a7`
- `oracleJsonSha256` / `stateGraphSha256` / `actionGraphSha256`: `e1f7f5ccfbc2af8fb9569cf31a5a86c95759e9cd5d61b53f78edc61996347df1`

## C0-03 — pomiar rzutu treści sceny na publiczne API (ukończone, pilot)

### Co zostało zrobione
- `run-c0-03-pilot.mjs` naprawiony (błąd składni w `scope_note`), dodano `selectTextNode(page)` i `validateSceneTree(page, rootId)`, pole `method` opisuje rzut rzeczywistego drzewa z fixture na oba API (rename + odczyt `name`).
- `rust-slice/src/main.rs`: dodano `build_doc_from_fixture()` deserializujące prawdziwe drzewo C0-02 (`page.nodes`, `orderedRootIds`, `metadata`); natywna parte ładuje fixture przez env `C003_FIXTURE`.
- Stare pomiary `pilot-raw-*.json` / `pilot-raw-results.json` (rename) zachowane jako odrębne; nowe wyniki w `pilot-raw-projection-*.json` / `pilot-raw-projection-results.json`.

### Wyniki (6 briefów, 390px, jeden stan na brief)
| brief | state | native p50/p95 (ms) | openPencil p50/p95 (ms) | idy LH/OP | name r/w LH/OP | hash | drzewo OK |
|---|---|---|---|---|---|---|---|
| F01-1 | invite:pending | 0.021/0.028 | 0.006/0.007 | true/true | true/true | true | true |
| F02-1 | catalog:default | 0.079/0.102 | 0.006/0.006 | true/true | true/true | true | true |
| F03-1 | today:empty | 0.016/0.022 | 0.006/0.007 | true/true | true/true | true | true |
| F04-1 | inventory:default | 0.094/0.119 | 0.006/0.006 | true/true | true/true | true | true |
| F05-1 | courses:default | 0.058/0.070 | 0.006/0.007 | true/true | true/true | true | true |
| F06-1 | home:default | 0.066/0.079 | 0.005/0.007 | true/true | true/true | true | true |

Wszystkie sceny: identyfikatory zachowane po rename, odczyt `name` potwierdzony, hash fixture zgodny z manifestem, drzewo sceny osiągalne z root (brak problemów).

### Ograniczenia
- Mierzy wyłącznie zmianę `name` i odczyt po stabilnym ID — nie projekcję całej treści sceny, nie układ, nie render, nie end-to-end onboarding.
- OpenPencil odwzorowuje tylko wspierany podzbiór (frame root + pojedynczy text dziecko) na tych samych ID; pozostałe węzły sceny nie są mapowane na kompatybilny model.
- LayoutHero rename nadpisuje `name` węzła; początkowa nazwa z fixture nie jest porównywana — to pomiar mutacji+odczytu, nie zmiany treści biznesowej.
- Pilot na jednej szerokości (390px) i jednym stanie na brief.

## Kolejne kroki (rekomendowane)
1. Wyczyść ostrzeżenie kompilatora w `rust-slice/src/main.rs:94` (`width` nieużywane → `_width`).
2. Rozszerz C0-03 o więcej szerokości/stanów i zusätzliche właściwości (poza `name`) — wymaga C0-03+ / N0-10.
3. W pełnym porównaniu uwzględnij mapowanie reszty węzłów sceny na model OpenPencil (obecnie tylko podzbiór).
4. Zatwierdź raport przez maintainera przed reconocowaniem prac jako zakończone.

## Pliki zmienione
- `docs/competitive/evidence/C0-02/fixtures/generate_fixtures.py`
- `docs/competitive/evidence/C0-02/fixtures/fixtures-manifest.json` (regenerowane)
- `docs/competitive/evidence/C0-02/corpus-manifest.json`
- `docs/competitive/evidence/C0-02/oracle.json`
- `docs/competitive/evidence/C0-02/validate_hashes.py`
- `docs/competitive/evidence/C0-03/run-c0-03-pilot.mjs`
- `docs/competitive/evidence/C0-03/rust-slice/src/main.rs`
- `docs/competitive/evidence/C0-03/pilot-raw-projection-results.json` (nowe, wygenerowane)
- `docs/competitive/evidence/C0-03/pilot-raw-projection-*.json` (nowe, wygenerowane)

## Aktualna rewizja walidacji

Źródłem bieżących sum są manifesty C0-02. Skrót własny korpusu `2b4bbc3f45ded05b4848ff6a71f4878305ff41f6df8773ed8a1770f43d947319` pomija oba własne odsyłacze skrótów. Skrót orakla `c95c7132a0fdccdfa7096bf389305709e4f678dcfc8ed15e64b9fa18c39a33d4` obejmuje odsyłacz do korpusu. Walidator sprawdza odsyłacze w obu kierunkach oraz rozmiary i SHA-256 wszystkich plików. Wcześniejsze wartości w raporcie dokumentują wcześniejsze wersje metadanych.
