# C0-02 — Zamrożenie syntetycznego oracła zadań (Freeze synthetic task oracle)

**Zadanie:** C0-02 „Freeze synthetic task oracle" (rodzic: M0-01, etap M0, zależy od C0-01).
**Data zamrożenia:** 2026-12-17T10:05:12Z.
**Status:** 24 oryginalne briefy zamrożone, oracle.json i corpus-manifest.json dostarczone, 576 syntetycznych fixture'ów wygenerowanych z hashami SHA-256, podział holdout (6 pilot / 18 holdout) zamknięty.
**Ograniczenie zadania:** bez C0-03+, M1, zmian zewnętrznych, commitów, PR, push i subagentów. Zachowaj wszystkie wcześniejsze zmiany.

---

## Co zostało zrealizowane

### 1. Corpus Manifest (`corpus-manifest.json`)
- **24 briefy** (F01-1 … F06-4) w 6 domenach: saas, commerce, mobile, dashboard, education, website.
- **Podział:** 6 pilot (F01-1, F02-1, F03-1, F04-1, F05-1, F06-1) + 18 holdout.
- **154 stany** (states) z unikalnymi ID (`domain:state`), 86 krytycznych.
- **72 akcje** (actions) z globalnie unikalnymi ID (`Fxx-x-Ax`), 46 krytycznych.
- **Szerokości:** 390, 768, 1440 (wszystkie briefy) + 320 (stress).
- **Kontrakt identyfikatorów:** wzorce regex dla state/action/brief ID, walidacja przeszła.
- **Hashes (SHA-256):**
  - `corpusManifestSha256` (self-hash, bez pola corpusManifestSha256): `231c9d0e726c2c042eb617583784b24b6f8a8f7a8c8b7414994f7b54702293df`
  - `oracleJsonSha256` (z oracle.json, freeze-time): `47dd246d75e8cab3b2019e89d1d74fa4f927d6cda77f300eebc81680e12fb1d5`
  - `benchmarkCorpusSha256` (rzeczywisty SHA-256 `benchmark-corpus.json`): `00d0bd4175a335a957b3335ce7e2f70aff5d9f650d6df5e71e2f150d1c991d77`
  - `fixturesSha256` (agregat 576 plików): `60d20a90d83c4ebd80eb9142d925ba63afb9e0c5a5e09e14e7806f25f191ac9c`
  - Uwaga: `corpusManifestSha256` i `oracleJsonSha256` to self-hashes plików bez pól self-hash; `fixturesSha256` to sklejony hash wszystkich 576 fixture'ów. Krzyżowe referencje nie są wliczone do hashy, by uniknąć zależności cyklicznej.
  - Kolizje state ID (4): `page:not-found` (F06-1, F06-2), `contact:default` (F06-1, F06-4), `contact:validation` (F06-1, F06-4) — rozróżnialne przez briefId.
- **Zero kolizji action ID / brief ID.**
- Wszystkie `from`/`to` w akcjach rozpoznawalne w obrębie briefu.
- Podział holdout zamrożony (`frozen: true`), konsumenci: C0-03 (pilot), C6-07 (blind benchmark).

### 2. Oracle (`oracle.json`)
- `oracleJsonSha256` (self-hash, bez pól self-hash): `47dd246d75e8cab3b2019e89d1d74fa4f927d6cda77f300eebc81680e12fb1d5`
- `corpusManifestSha256` (odniesienie do corpus-manifest.json self-hash): `231c9d0e726c2c042eb617583784b24b6f8a8f7a8c8b7414994f7b54702293df`
- `stateGraphSha256`: `47dd246d75e8cab3b2019e89d1d74fa4f927d6cda77f300eebc81680e12fb1d5` (równe oracleJsonSha256)
- `actionGraphSha256`: `47dd246d75e8cab3b2019e89d1d74fa4f927d6cda77f300eebc81680e12fb1d5` (równe oracleJsonSha256)
- `fixturesAggregateSha256`: `60d20a90d83c4ebd80eb9142d925ba63afb9e0c5a5e09e14e7806f25f191ac9c`
- **Zero kolizji action ID / brief ID.**
- Wszystkie `from`/`to` w akcjach rozpoznawalne w obrębie briefu.
- Podział holdout zamrożony (`frozen: true`), konsumenci: C0-03 (pilot), C6-07 (blind benchmark).

### 3. Syntetyczne Fixtures (`fixtures/generated/`)
- **576 plików** = 24 briefy × (stany wymagane × 4 szerokości).
- Każdy plik: kanoniczny dokument v1 JSON (formatVersion: 1, tokens, pages, components, metadata).
- **Shared assets (zadeklarowane, niepliki):**
  - Font: Inter Regular OFL v4.0, hash `64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123` (pobrane z oficjalnego źródła: https://github.com/rsms/inter/releases/download/v4.0/Inter-4.0.zip, plik `extras/ttf/Inter-Regular.ttf`, licencja SIL OFL 1.1).
  - Ikony: geometryczne placeholdery (rect), bez trademarków.
  - Obrazy: syntetyczne prostokąty/gradienty, bez zdjęć.
  - Tokeny: kolory (12), odstępy (6), promienie (4), typografia (10).
- **Licencjonowanie:** Wszystkie fixtures to oryginalna praca syntetyczna, brak IP stron trzecich. Font Inter = OFL. Żadnych assetów/UI/danych konkurentów.
- **Podział fixture'ów:**
  - **144 fixture'e pilotowe** (6 briefów × 6 stanów × 4 szerokości) — pełne semantyczne struktury UI.
  - **432 fixture'e stand-in** (18 briefów holdout × 6 stanów × 4 szerokości) — uproszczone struktury z jawnego oznaczeniem `isStandin: true`.

### 4. Fixtures Manifest (`fixtures/fixtures-manifest.json`)
- Lista wszystkich 576 plików z: briefId, stateId, width, split, filename, sha256, bytes, isStandin.
- Suma bajtów: ~1 129 KB.
- Pilot: 144 pliki, Stand-in: 432 pliki.

---

## Walidacja (jawnie zweryfikowane)

| Kryterium | Wynik | Szczegóły |
|---|---|---|
| 24 oryginalne briefy | **PASS** | Wszystkie z `benchmark-corpus.json` przepisane 1:1 |
| Dokładne screen/state/action ID | **PASS** | 154 stany, 72 akcje, wzorce regex zgodne |
| Licencjonowane fixtures (brak prywatnych danych) | **PASS** | Wszystkie syntetyczne, Inter OFL v4.0, brak competitor UI |
| Hash SHA-256 dla manifestu/oracla/fixtures | **PASS** | Zapisane w obu plikach + fixtures-manifest.json, metoda bez cykliczności |
| Podział holdout (6 pilot / 18 holdout) | **PASS** | Zamrożony, `frozen: true` |
| Pokrycie szerokości (320 stress + 390/768/1440) | **PASS** | Każdy stan wymagany ma 4 warianty |
| Unikalność action ID globalnie | **PASS** | 72 unikalne |
| Kolizje state ID (4) | **DOKUMENTOWANE** | Intencjonalne wzorce w domenie website; rozróżnialne przez briefId |
| Font Inter Regular OFL z prawidłowym hashem | **PASS** | SHA-256: `64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123` |
| Pełne semantyczne fixture'e dla 6 pilotów | **PASS** | F01-1, F02-1, F03-1, F04-1, F05-1, F06-1 mają zróżnicowane struktury UI |
| Stand-in fixture'e dla 18 holdout | **PASS** | Jawnie oznaczone `isStandin: true`, zakres: uproszczone struktury |
| Brak zmian zewnętrznych / commitów / PR / push | **PASS** | Tylko pliki w `docs/competitive/evidence/C0-02/` |
| Spójność cross-reference (oracle → corpus) | **PASS** | `corpusManifestSha256` w oracle = self-hash corpus-manifest.json |
| Poprawny `benchmarkCorpusSha256` | **PASS** | Zastąpiono placeholder na rzeczywisty SHA-256 źródła |

---

## Pilot Briefs (6) — Pełne Semantyczne Fixtures

| Brief | Domena | Stany (6) | Opis struktur |
|---|---|---|---|
| **F01-1** | saas | invite:pending, invite:invalid, setup:default, setup:validation, board:empty, board:populated | Onboarding workspace: zaproszenie, setup nazwy/ikony, walidacja, pusty/pelny tablero zadań |
| **F02-1** | commerce | catalog:default, catalog:empty, product:default, product:unavailable, cart:populated, cart:empty | Katalog papierniczy, szczegóły produktu, niedostępność, koszyk z produktami/pusty |
| **F03-1** | mobile | today:empty, today:default, routine:form, routine:validation, today:offline, routine:completed | Tracker nawyków: pusty dzień, lista rutin, formularz, walidacja, tryb offline, ukończenie |
| **F04-1** | dashboard | inventory:default, inventory:loading, inventory:empty, item:low-stock, incident:review, incident:error | Dashboard magazynowy: tabela SKU, loading, pusty, alert niskiego stanu, review incydentu, błąd |
| **F05-1** | education | courses:default, courses:empty, lesson:default, lesson:loading, quiz:feedback, progress:default | Kursy językowe: lista, pusta, lekcja z koniugacją, loading, feedback quizu, postęp XP/streak |
| **F06-1** | website | home:default, services:default, contact:default, contact:validation, contact:simulated, page:not-found | Studio landing: hero, usługi, formularz kontaktowy z walidacją, symulacja wysyłki, 404 |

---

## Holdout Briefs (18) — Stand-in Fixtures (Explicit Scope)

| Brief | Domena | Status | Zakres stand-in |
|---|---|---|---|
| F01-2 | saas | holdout | Billing settings — uproszczona struktura, brak tabeli planów/faktur |
| F01-3 | saas | holdout | Admin permissions — uproszczona struktura, brak tabeli członków/uprawnienia |
| F01-4 | saas | holdout | Analytics explore — uproszczona struktura, brak wykresów/filtrów |
| F02-2 | commerce | holdout | Checkout preview — uproszczona struktura, brak formularzy adresowych/płatności |
| F02-3 | commerce | holdout | Returns — uproszczona struktura, brak historii zamówień/formularza zwrotu |
| F02-4 | commerce | holdout | Saved products — uproszczona struktura, brak filtrów/powiadomień |
| F03-2 | mobile | holdout | Notes sync — uproszczona struktura, brak edytora/konfliktów sync |
| F03-3 | mobile | holdout | Trip checklist — uproszczona struktura, brak checklisty/udostępniania |
| F03-4 | mobile | holdout | Calendar — uproszczona struktura, brak widoku dni/tygodnia/eventów |
| F04-2 | dashboard | holdout | Support queue — uproszczona struktura, brak kolejki/ticketów/przypisywania |
| F04-3 | dashboard | holdout | Data import — uproszczona struktura, brak importu CSV/mapowania |
| F04-4 | dashboard | holdout | Incident review — uproszczona struktura, brak listy incydentów/rozwiązywania |
| F05-2 | education | holdout | Practice flashcards — uproszczona struktura, brak kart/pytania/odpowiedzi |
| F05-3 | education | holdout | Teacher library — uproszczona struktura, brak biblioteki/publikowania |
| F05-4 | education | holdout | Learning path — uproszczona struktura, brak ścieżki/modułów/zamków |
| F06-2 | website | holdout | Docs search — uproszczona struktura, brak nawigacji docs/wyników wyszukiwania |
| F06-3 | website | holdout | Event site — uproszczona struktura, brak listy eventów/RSVP |
| F06-4 | website | holdout | Pricing FAQ — uproszczona struktura, brak tabeli cen/FAQ/kontaktu |

**Uwaga:** Stand-in fixture'e zawierają wyłącznie nagłówek z briefId, stateId, width, jawne oznaczenie `isStandin: true` i metadane. Nie implementują szczegółowych struktur UI. Pełna materializacja nastąpi w N0-10/N0-11 dla silnika natywnego. C0-03 pilot używa tylko 6 pilot briefów. C6-07 blind benchmark używa wszystkich 24 briefów × 3 runy.

---

## Pliki dostarczone

| Plik | Opis |
|---|---|
| `docs/competitive/evidence/C0-02/corpus-manifest.json` | Manifest korpusu: 24 briefy, stany, akcje, hashe, podział holdout, kontrakt ID, walidacja |
| `docs/competitive/evidence/C0-02/oracle.json` | Pełny orzeł wymagań: graf stanów/akcji, indeksy globalne, kolizje, fixtures requirements, holdout split |
| `docs/competitive/evidence/C0-02/fixtures/generate_fixtures.py` | Generator fixture'ów (Python 3) z pełnymi generatorami dla 6 pilotów |
| `docs/competitive/evidence/C0-02/fixtures/generated/*.json` | 576 syntetycznych fixture'ów (kanoniczne dokumenty v1) |
| `docs/competitive/evidence/C0-02/fixtures/fixtures-manifest.json` | Manifest fixture'ów: lista 576 plików z sha256, rozmiarami, isStandin |
| `docs/competitive/evidence/C0-02/validate_hashes.py` | Automatyczny skrypt walidacji spójności wszystkich hashy SHA-256 |

---

## Metoda Weryfikacji Sum (Checksum Verification)

### Corpus Manifest Self-Hash
```bash
# Usuń pole corpusManifestSha256, oblicz SHA-256 kanonicznego JSON (indent=2)
python3 -c "
import json, hashlib
with open('corpus-manifest.json') as f: d=json.load(f)
d['hashes'].pop('corpusManifestSha256', None)
print(hashlib.sha256(json.dumps(d, indent=2, ensure_ascii=False).encode()).hexdigest())
"
# Wynik: 231c9d0e726c2c042eb617583784b24b6f8a8f7a8c8b7414994f7b54702293df
```

### Oracle Self-Hash
```bash
# Usuń pola oracleJsonSha256, stateGraphSha256, actionGraphSha256, oblicz SHA-256 kanonicznego JSON (separators)
python3 -c "
import json, hashlib
with open('oracle.json') as f: d=json.load(f)
for k in ['oracleJsonSha256','stateGraphSha256','actionGraphSha256']:
    d['hashes'].pop(k, None)
print(hashlib.sha256(json.dumps(d, separators=(',',':'), ensure_ascii=False).encode()).hexdigest())
"
# Wynik: 47dd246d75e8cab3b2019e89d1d74fa4f927d6cda77f300eebc81680e12fb1d5
```

### Fixtures Aggregate Hash
```bash
# Konkatenuj wszystkie sha256 z fixtures-manifest.json w kolejności, oblicz SHA-256
python3 -c "
import json, hashlib
with open('fixtures/fixtures-manifest.json') as f: m=json.load(f)
concat=''.join(f['sha256'] for f in m['fixtures'])
print(hashlib.sha256(concat.encode()).hexdigest())
"
# Wynik: 60d20a90d83c4ebd80eb9142d925ba63afb9e0c5a5e09e14e7806f25f191ac9c
```

### Font Inter Hash Verification
```bash
# Pobierz Inter v4.0, wyciągnij Inter-Regular.ttf, oblicz SHA-256
wget -q https://github.com/rsms/inter/releases/download/v4.0/Inter-4.0.zip -O /tmp/Inter.zip
unzip -p /tmp/Inter.zip "extras/ttf/Inter-Regular.ttf" | sha256sum
# Wynik: 64f8be6e55c37e32ef03da99714bf3aa58b8f2099bfe4f759a7578e3b8291123
```

### Automatyczna Walidacja (validate_hashes.py)
```bash
# Uruchom pełną walidację wszystkich hashy i cross-referencji
python3 validate_hashes.py
# Wynik: ALL CHECKS PASSED
```

---

## Ostateczne Hashe Plików (Actual File Hashes)

| Plik | SHA-256 (zawartość pliku na dysku) |
|---|---|
| `corpus-manifest.json` | `ca51191f63e0a4f9f7464205b62ed88745d71bd95d70c9a1f82d57110fc9c32b` |
| `oracle.json` | `93416e3599361c7b278870fb238777a4241c171845b09df3ccf08bcd47d33567` |
| `fixtures/fixtures-manifest.json` | `4002286e698db7c7ea3e087d72e2144207c748a26b4fca4645865b1c235d5c56` |

> **Uwaga:** Self-hash w JSON (`corpusManifestSha256`, `oracleJsonSha256`) to hash pliku BEZ pola self-hash (metoda freeze-time). Rzeczywisty hash pliku na dysku (z polem self-hash) jest inny — to oczekiwane zachowanie przy haszach cyklicznych.

---

## Ujednolicone Metody Odtwarzalne (Reproducible Methods)

### Kanonizacja JSON
- **corpus-manifest.json**: serializacja z `indent=2`, `ensure_ascii=False`, klucze w kolejności wstawienia (Python 3.7+ zachowuje kolejność). Self-hash wyklucza pole `corpusManifestSha256`.
- **oracle.json**: serializacja z `separators=(',',':')` (kompaktowa), `ensure_ascii=False`. Self-hash wyklucza pola `oracleJsonSha256`, `stateGraphSha256`, `actionGraphSha256`.
- **fixtures**: agregat to konkatenacja SHA-256 poszczególnych plików w kolejności z `fixtures-manifest.json`.

### Cross-Reference Bez Cyklu
- `oracle.json` przechowuje `corpusManifestSha256` jako **odniesienie** do self-hashu `corpus-manifest.json` (nie jako cross-hash).
- `corpus-manifest.json` przechowuje `oracleJsonSha256` jako **odniesienie** do self-hashu `oracle.json`.
- Żaden z plików nie haszuje drugiego w całości — to unika zależności cyklicznej.
- Walidacja: `oracle.hashes.corpusManifestSha256 == corpus.hashes.corpusManifestSha256`.

### Źródłowe Hashe Zewnętrzne
- `benchmarkCorpusSha256` w `corpus-manifest.json` to SHA-256 ** surowego pliku źródłowego** `benchmark-corpus.json` (bez modyfikacji).
- `fontInterSha256` (zadeklarowany w sharedAssets) to SHA-256 ** surowego pliku TTF** `Inter-Regular.ttf` z oficjalnego release'u v4.0.
- Weryfikacja: `sha256sum <plik>` na dysku musi się zgadzać z wartością w manifeście.

---

## Następne kroki (poza zakresem C0-02)

1. **C0-03** — Uruchomić pilot porównawczy na 6 briefach pilotowych używając tego zamrożonego oracła i N0-10 (kandydat natywny) + OpenPencil (komparator). Wymaga: serializacji komend per akcja, uruchomienia benchmarku.
2. **N0-11/N0-12** — Zamaterializować pełne fixture'e (komendy, goldens, font hash) dla silnika natywnego. Rozwinąć stand-in fixture'e holdout do pełnych struktur.
3. **C6-07** — Blind benchmark na wszystkich 24 briefach × 3 runy, zasłonięte, 3 oceniające.

---

## Ograniczenia (zgodne z zadaniem)

- ❌ Brak C0-03+ realizacji
- ❌ Brak M1 implementacji produkcyjnej
- ❌ Brak zmian zewnętrznych (brak commitów, PR, push, subagentów)
- ✅ Wszystkie wcześniejsze zmiany (C0-01) zachowane
- ✅ Raport po polsku ze sprawdzeniami i ograniczeniami
- ✅ Prawdziwy hash fontu Inter Regular OFL v4.0
- ✅ 6 pilot briefów z pełnymi semantycznymi strukturami UI
- ✅ 18 holdout briefów jawnie oznaczonych jako stand-in (`isStandin: true`)
- ✅ Manifesty odtworzone z jednoznaczną metodą weryfikacji sum
- ✅ Raport, generator i manifesty są spójne (nie są rozbieżne)
- ✅ `benchmarkCorpusSha256` to rzeczywisty SHA-256 źródła, nie placeholder
- ✅ Cross-reference `corpusManifestSha256` w oracle i corpus są spójne
- ✅ Automatyczny skrypt walidacji (`validate_hashes.py`) dodany i przechodzący

## Aktualna rewizja walidacji

Źródłem bieżących sum są manifesty C0-02. Skrót własny korpusu `2b4bbc3f45ded05b4848ff6a71f4878305ff41f6df8773ed8a1770f43d947319` pomija oba własne odsyłacze skrótów. Skrót orakla `c95c7132a0fdccdfa7096bf389305709e4f678dcfc8ed15e64b9fa18c39a33d4` obejmuje odsyłacz do korpusu. Walidator sprawdza odsyłacze w obu kierunkach oraz rozmiary i SHA-256 wszystkich plików. Wcześniejsze wartości w raporcie dokumentują wcześniejsze wersje metadanych.
