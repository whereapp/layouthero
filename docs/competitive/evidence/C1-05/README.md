# C1-05 — Pętla poleceń bezgłówowa (headless CLI loop)

Dowód dla `C1-05` (zadanie nadrzędne `M1-11`, metryki `K08`, `K13`) z [`docs/competitive/backlog.json`](../../backlog.json).

## Zadanie

> **Akceptacja:** Skompilowane CLI tworzy/edytuje/zapisuje/otwiera/renderuje tę samą rewizję, w trybie offline bez Node/Chromium; testy kontraktów błędów JSON i zakresu.

Binarka `target/release/lh-cli` i testy jednostkowe/integracyjne `lh-commands` oraz `lh-cli` to powierzchnie, które ten przebieg uruchomił.

## Dowody

| Plik | Opis |
|---|---|
| [`cli-test-output.log`](cli-test-output.log) | Pełny wyjście `cargo test --locked -p lh-commands -p lh-cli --offline` (54 testy: 6+1+8+6+6+5+22 = **54 passed**, 0 failed) |
| [`runtime-graph.txt`](runtime-graph.txt) | `cargo tree --locked -p lh-cli --edges normal` + `ldd target/release/lh-cli` |
| [`verify.py`](verify.py) | Samodzielny skrypt weryfikujący (uruchamiany z `PATH=""`, `LANG=C`) |
| [`report.json`](report.json) | Wynik `python3 verify.py` — pętla pozytywna + kontrakty błędów + testy współbieżności |

## 1. Graf zależności i środowisko uruchomieniowe (K13: brak Node/Chromium/OpenPencil/sieci)

**Zależności cargo (wycinek):**
```
lh-cli → lh-adapter → lh-core, lh-layout, lh-render, lh-text
lh-cli → lh-commands → lh-core
lh-core → serde, serde_json, thiserror, uuid
lh-render → image (png, gif, webp, jpeg, tiff, qoi, exr, ravif), rayon, rgb
lh-text → sigilbuzz (kształtowanie tekstu), lh-core
```

Pełne drzewo w [`runtime-graph.txt`](runtime-graph.txt) (linie 1–208).

**Zależności dynamiczne (ldd):**
```
linux-vdso.so.1
libgcc_s.so.1
libm.so.6
libc.so.6
/lib64/ld-linux-x86-64.so.2
```

**Wniosek:** Zero zależności od `node`, `chromium`, `openpencil`, `libcurl`, `reqwest`, `hyper`, `tokio-tls`, `openssl-sys` ani innych klientów sieciowych. Binarka jest w pełni samowystarczalna (statically linked Rust crates + libc/gcc/m).

## 2. Pętla pozytywna (init → inspect → apply --dry-run → apply → inspect → render)

| Krok | Polecenie | Rewizja | Czas [ms] |
|---|---|---|---|
| init | `lh-cli --root ... init doc.json` | 1 | ~1.9 |
| apply --dry-run | `lh-cli apply doc.json --expected 1 --dry-run` | podgląd 2 | ~1.8 |
| apply | `lh-cli apply doc.json --expected 1` | 2 | ~2.0 |
| inspect | `lh-cli inspect doc.json` | 2 | ~1.9 |
| render --png | `lh-cli render doc.json --width 160 --height 120 --png out.png` | 2 | ~2.1 |
| render --rgba | `lh-cli render doc.json --width 160 --height 120 --rgba out2.rgba` | 2 | – |
| render --scene | `lh-cli render doc.json --width 160 --height 120 --scene out2.scene.json` | 2 | – |

Wszystkie kroki zwracają **ten sam numer rewizji** (`2` po apply, `3` po teście współbieżności) i identyczne hasze dokumentu.

**Hasze artefaktów (z `report.json`):**
- `documentSha256`: `40f821b85ec53245295fb422b0a66f8725a4cc25daa4c5a86113c5c9942564f3`
- `pngSha256`: `69756c70ccbcf3ef187ccc7cc8d35f991b1e391cd19d172141d96b9cd5124692`
- `rgbaSha256`: `8391dfcfebd27460631630db8c18b7ddf55dfba7ce9583b33877f208f8e3a24d`
- `sceneSha256`: `08c59d651b9602268c48fdb9a1f8ea82450acf192aa1c711829f147afa05ad73`

PNG weryfikowany nagłówkiem `\x89PNG\r\n\x1a\n`, RGBA ma rozmiar `160×120×4 = 76800` bajtów, scena JSON zawiera pole `nodes`.

## 3. Kontrakty błędów JSON i testy zakresu (K08, K13)

Każdy test negatywny asercje: `{"ok":false,"error":{"code":"<KOD>"}}` oraz **niezmienność SHA-256 dokumentu po odrzuconym wywołaniu**.

| # | Scenariusz | Kod błędu | Weryfikacja niezmienności |
|---|---|---|---|
| 1 | Stara rewizja (`--expected 1` po zapisie rew. 2) | `REVISION_CONFLICT` | SHA-256 niezmienny |
| 2 | Brak dokumentu (`inspect missing.json`) | `NOT_FOUND` | – |
| 3 | Trawersja ścieżki `../outside.json` | `NOT_FOUND` | – |
| 4 | Trawersja wyjścia `render ... --png ../outside.png` | `NOT_FOUND` | Plik nie powstaje poza `--root`, SHA-256 niezmienny |
| 5 | Symlink uciekający z `--root` (`link.json` → `../outside2.json`) | `NOT_FOUND` | – |
| 6 | Złamany JSON w pliku batch | `INVALID_INPUT` | SHA-256 niezmienny |
| 7 | Duplikat `--expected` (`--expected 2 --expected 2`) | `INVALID_INPUT` | SHA-256 niezmienny |
| 8 | Argument nadmiarowy (`inspect doc.json extra_arg`) | `INVALID_INPUT` | SHA-256 niezmienny |
| 9 | Nadpisanie bez `--overwrite` (`init doc.json` drugi raz) | `IO_FAILURE` | SHA-256 niezmienny |
| 10 | Przekroczenie limitu rozmiaru dokumentu (>50 MB) / głębokości węzłów | `LIMIT_EXCEEDED` | SHA-256 niezmienny (testowane `inspect`, `apply --dry-run`, `render`) |
| 11 | Współbieżne dwa `apply` z tym samym `--expected 2` | 1× `SUCCESS` + 1× `REVISION_CONFLICT` | Porażka nie zmienia dokumentu; zwycięzca podnosi rewizję do 3 |

Wszystkie kody błędów potwierdzone: **`REVISION_CONFLICT`, `NOT_FOUND`, `INVALID_INPUT`, `IO_FAILURE`, `LIMIT_EXCEEDED`** (patrz `report.json` → `errors`).

## 4. Testy `cargo test` — podsumowanie

| Pakiet | Testy | Wynik |
|---|---|---|
| `lh-cli` (lib) | 6 | ✅ passed |
| `lh-cli` (apply) | 1 | ✅ passed |
| `lh-cli` (apply_dry_run) | 8 | ✅ passed |
| `lh-cli` (init_inspect) | 6 | ✅ passed |
| `lh-cli` (path_security) | 6 | ✅ passed |
| `lh-cli` (render) | 5 | ✅ passed |
| `lh-commands` (lib) | 22 | ✅ passed |
| **Suma** | **54** | **54 passed, 0 failed** |

Pełne logi w [`cli-test-output.log`](cli-test-output.log).

## 5. Ograniczenia i znane luki

1. **Undo/redo jest sesyjne (w pamięci), niepersystentne między wywołaniami CLI.**
   - `lh-cli undo` / `redo` w nowym procesie zwracają `INVALID_INPUT` (`nothing to undo/redo`), bo historia cofania nie jest zapisywana w pliku dokumentu ani w lockfile. To jest **zgodne z projektem** — historia undo/redo jest lokalna dla instancji `CommandEngine` (patrz `lh-commands/src/lib.rs`). W UI (przeglądarka) undo/redo działają, bo stan przechowywany jest w pamięci aplikacji.

2. **Doradczy plik blokady (`<doc>.lh.lock`) nie jest usuwany po zwolnieniu:**
   - Zgodnie z `benchmarks/native/cli/src/main.rs` plik pomocniczy `.lh.lock` jest celowo pozostawiany po zakończeniu mutacji (`init`, `apply`, `undo`, `redo`), aby oczekujące procesy `lh-cli` na `File::lock()` nie ścigały się na odpiętym i-węźle. Blokada chroni wyłącznie współpracujące wywołania `lh-cli` (nie blokuje obcych procesów zewnętrznych).

3. **Zakres testu `LIMIT_EXCEEDED` w `verify.py` vs testy jednostkowe:**
   - `verify.py` sprawdza limit rozmiaru pliku (`> 50 MB`, `MAX_DOCUMENT_BYTES`); pozostałe limity (`MAX_NODE_DEPTH`, limit wsadu) są objęte testami jednostkowymi/integracyjnymi w `lh-core`, `lh-commands` i `lh-cli` (`cli-test-output.log`).

4. **Środowisko testowe: `PATH=""`, `LANG=C`, izolowany `--root`.**
   - To gwarantuje brak dostępu do Node, Chromium, sieci i narzędzi systemowych. `HOME` wskazuje na tymczasowy katalog roboczy.

## 6. Odtworzenie

Z katalogu `layouthero`:

```sh
# 1. Testy jednostkowe i integracyjne
cargo test --locked -p lh-commands -p lh-cli --offline

# 2. Graf zależności
cargo tree --locked -p lh-cli --edges normal
ldd target/release/lh-cli

# 3. Pełna weryfikacja end-to-end (offline, bez Node/Chromium)
python3 docs/competitive/evidence/C1-05/verify.py
```

Wymagania: Rust toolchain (zgodny z `rust-toolchain.toml`), Python 3. Binarka `target/release/lh-cli` musi istnieć (`cargo build --locked --release -p lh-cli`).

---

**Status:** ✅ Wszystkie kryteria akceptacji spełnione. CLI działa w trybie headless/offline, zwraca spójne rewizje, egzekwuje kontrakty błędów JSON i izolację ścieżek (K08, K13).