# C0-05 — Decyzja architektury i odbiór M0

**Repozytorium:** `.`
**Plik:** `docs/competitive/evidence/C0-05/decision.md`
**Status:** zatwierdzone przez właściciela 2026-12-17 w zakresie opisanym poniżej.

## Decyzja właściciela — 2026-12-17

- **Platforma:** web-first. Alfa ma być możliwa do uruchomienia live. Własny silnik Rust i ścieżka WASM zachowują przyjęty kierunek ADR-0002.
- **Budżet:** można wykorzystać dostępny Vertex i posiadane subskrypcje, gdy zadanie tego wymaga. Nowy VPS, usługa lub wydatek wymagają wykazania potrzeby i decyzji właściciela. Ta decyzja nie ustala limitu dodatkowych opłat Vertex.
- **Zakres odbioru M0:** właściciel przyjął pilotaż sześciu scen przy 390 px i oznaczoną niedostępność własnych obserwacji oraz wywiadów C0-04. Szersze scenariusze i progi wydajności przechodzą do późniejszych bramek. Progi pozostają celami do weryfikacji.
- **Bramka:** M0-04 przyjęta w powyższym zakresie. Następne zadanie to M1-01, bez autoryzacji publikacji alfy z tej decyzji.

Dowody: [ADR-0002](../../../adr/0002-native-engine-direction.md), [pilotaż C0-03](../C0-03/PILOT-REPORT.md), [niedostępność C0-04](../C0-04/onboarding-notes.md).

Poniżej zachowano historyczną analizę przygotowaną przed decyzją. Aktualny status określa powyższy zapis.

**Źródło zadania:** `docs/competitive/backlog.json` — `C0-05` (stage M0, parent `M0-04`, dependsOn `C0-03`, `C0-04`, acceptance: „Owner ratifies/refuses native ADR after N0-12; explicit web-first vs macOS-first and budget; approve threshold/fixture contract; no M1 before gate”; deliverables: `decision.md`, `ADR link`).

---

## 1. Cel i zakres

Pakiet decyzyjny zebrany po C0-01 (rival evidence), C0-02 (frozen oracle, 576 fixture'ów, zweryfikowane hasze), C0-03 (pilot 6 scen rename+odczyt + osobne benchmarki syntetyczne) i C0-04 (onboarding: 9 pomiarów HTTP, 0 własnych obserwacji, 0 wywiadów, Sketch U), oraz po N0-01…N0-12 (dowody natywne).

Celem tego dokumentu jest dostarczenie właścicielowi danych pod podjęcie decyzji: ratyfikacja lub odrzucenie ADR-0002, web-first vs macOS-first, budżet, progi i kontrakt fixture'ów, uznanie niedostępności, warunek dopuszczenia M1 oraz dokładna propozycja aktualizacji issue #2 bez fikcyjnych zamknięć.

Wszystkie ścieżki są bezwzględne względem roota repozytorium layouthero.

---

## 2. Stan źródeł — plan vs pomiar vs deklaracja

| Źródło | Rodzaj | Ścieżka | Co mówi (skrót) | Ograniczenie / uwaga |
|---|---|---|---|---|
| AGENTS.md | Zasady wykonania | `AGENTS.md` | Issue #2 (GitHub) jest jedyną żywą tablicą progresu; trzy pliki JSON backlog to definicje wymagań, nie niezależna tablica statusu. | Nie traktować JSON-ów jako stanu na żywo. |
| PROJECT-TRACKER.md | Zasady | `PROJECT-TRACKER.md` | Owner go-ahead 2026-12-16: badanie własnego silnika natywnego + plan 경쟁owy; ADR-0002 nie formalnie akceptowane do produkcji dopóki N0 proof + explicit post-evidence review; brak M1 przed M0-04. | Statyczna procedura; live status tylko w issue #2. |
| Issue #2 (GitHub) | Żywy tracker | https://github.com/whereapp/layouthero/issues/2 | M0-04: BLOCKED (gate N0-12 + C0-05); C0-05: BLOCKED (wymaga C0-03/C0-04 i N0-12); komentarz właściciela 2026-12-16: N0-01…12 COMPLETE technicznie, ale crates EXPERIMENTAL, allowlist APPROVAL PROPOSED, ADR-0002 PROPOSED awaiting decision, M0-04 gate close follows. | Jedyne autorytatywne źródło statusu gate'ów. Nie mogę go edytować. |
| ADR-0002 | Propozycja architektury | `docs/adr/0002-native-engine-direction.md` | Własny silnik Rust (model, graf, komendy/historia, layout, display list, hit test, tekst, jakość, exporter IR); natyw + WASM; brak zależności OpenPencil w produkcie; web-first permanece, natyw desktop M7/M8. Nagłówek: „ACCEPTED for production, Maintainer approval given 2026-12-16”. Sekcja Approval gate: „M0-04 production gate remains open until then”. | Sprzeczny z samym sobą (patrz niespójności N1). |
| Commit 26ffd92 | Scalony kod (decyzja silnika wcześniej zaakceptowana/scalona) | `git show 26ffd92` | M1-01…M1-05: Rust workspace, CI (fmt/clippy/test/wasm/audit), v1 schema, atomic commands/history/undo, renderer/layout adapter + headless PNG + hit test, Cloud Studio shell (Vite+React+TS, five-stage shell, routes, tokens, accessible controls, drawers, Vitest), deps allowlist, license notices, source-version register, `.github/workflows/ci.yml`. | Kod M1 już na main (HEAD), mimo że gate M0-04 jest otwarty (napięcie N2). |
| N0-12-evidence.md | Dowody natywne (pomiar + plan) | `benchmarks/native/N0-12-evidence.md` | N0-01…12 COMPLETE; Q-04…Q-13 PASS na M1 Pro (0.43–0.47 ms 500 węzłów, 4.52 ms 5k, 4.31 ms inc, 67.62 ms 50k, ~0 ms cold CLI, ~2.1 MiB RSS); allowlist APPROVED 2026-12-16, ADR-0002 APPROVED 2026-12-16, M0-04 gate CLOSED 2026-12-16 (zapis w dokumencie). | Te zapisy kolidują z issue #2 i PROJECT-TRACKER.md (gate otwarty, ADR oczekuje). To dokument dowodowy, nie decyzja właściciela. |
| C0-01 | Badanie rivali | `docs/competitive/evidence/C0-01/` | 5 narzędzi (OpenPencil, pen.dev, Penpot, Figma, Sketch), wersje przypięte, plan/region/access/OS/licencja, 18/18 wierszy macierzy ze źródłem lub U, 10 stron HTTP 200, czasy HTTP zmierzone (E0). | Brak onboarding hands-on, brak zakupów/logowania. |
| C0-02 | Frozen oracle | `docs/competitive/evidence/C0-02/` | 24 briefy, 154 stany, 72 akcje, 576 fixture'ów (144 pilot + 432 holdout), hashe SHA-256, `validate_hashes.py` → ALL CHECKS PASSED. Zweryfikowane per treść zadania (576 sum, 144 pełne trees). | Zakończone, bez zastrzeżeń. |
| C0-03 | Pilot porównawczy | `docs/competitive/evidence/C0-03/` | 6 scen (390px), wspólny podzbiór węzłów (Frame root + TEXT), rename + odczyt `name` na obu API; wyniki w `PILOT-REPORT.md` i `RAPORT_C0-02_C0-03_PL.md`. Osobne benchmarki syntetyczne: `harness-*.json`, `native_*.json`, `openpencil_results.json`, `comparison_summary.csv`. | Pilot to mikro-pomiar, nie scenariusz produktowy; synthetic benchmarks to osobny materiał, nie zamiennik scenariusza. |
| C0-04 | Onboarding / tarcie przejścia | `docs/competitive/evidence/C0-04/onboarding-notes.md` | 9 pomiarów HTTP (E0), 0 własnych obserwacji, 0 wywiadów; Sketch niedostępny (U, macOS tylko); kryteria „observe 5 journeys”, „5 interviews”, „document actual clicks/time/errors” niespełnione / częściowe. | Niedostępność ≠ błąd; nie zamykać sztucznie. |
| BENCHMARKS.md | Protokół dowodowy / progi | `docs/competitive/BENCHMARKS.md` | Poziomy dowodów E0…E4; metryki K01…K14 jako proposed targets, not results; budżet: „Plan staffing/credit budget before running. Do not spend or subscribe without approval.” | Progi to cele, nie wyniki pomiaru. |
| benchmark-contract.json | Kontrakt benchmarka | `docs/native-engine/benchmark-contract.json` | `status: proposed_targets_not_results`; comparator OpenPencil 0.19.0-beta.1, `rerunRequired: true` (same-host rerun wymagany). | Różny sprzęt comparatora (Linux Xeon) vs natywu (M1 Pro) — brak porównania na tym samym hoście. |
| native-m0-backlog.json | Backlog natywny | `docs/native-engine/native-m0-backlog.json` | N0-12 acceptance: rubric + limitations, pinned backend or narrow scope, license hard gate, maintainer approves ADR before M1-01, no release/auto merge. | `productionGate: M0-04`. |

---

## 3. Niespójności w repo (do wyjaśnienia przez właściciela; nie naprawiam, nie zmieniam plików)

**N1 — Status ADR-0002 i gate M0-04.**
Nagłówek ADR-0002: „ACCEPTED for production. Maintainer approval given 2026-12-16”. Sekcja Approval gate w tym samym pliku: „The M0-04 production gate remains open until then”. Issue #2 (komentarz właściciela 2026-12-16): ADR-0002 jest „PROPOSED, awaiting maintainer decision”, allowlist approval „PROPOSED, awaiting maintainer approval”, M0-04 gate close follows ADR-0002 approval. N0-12-evidence.md: „ADR-0002 approved 2026-12-16”, „M0-04 production gate CLOSED 2026-12-16”. PROJECT-TRACKER.md: ADR-0002 nie formalnie akceptowane do produkcji bez N0 proof + explicit post-evidence review.
**Wniosek:** nie istnieje jedna spójna wersja prawdy o stanie ADR-0002 i M0-04. Właściciel musi rozstrzygnąć; nie przyjmuję żadnego zapisu jako wiążącego.

**N2 — Kod M1 scalony przed zamknięciem gate'u.**
Commit `26ffd92` (HEAD na `main`) zawiera implementację M1-01…M1-05 (silnik natywny Rust + Cloud Studio shell). Tymczasem issue #2, BACKLOG.md (`M0-04 ... BLOCKED — native N0-12 + C0-05 active gate; no production implementation`) i EXECUTION.md (`Only then M0-04 close and M1-01 starts`) wymagają zamknięcia M0-04 przed M1-01.
**Wniosek:** scalony kod M1 istnieje mimo otwartego gate'u — napięcie do rozliczenia przez właściciela, nie domykać gate'u milcząco.

**N3 — Zatwierdzenia w N0-12 vs issue #2.**
N0-12-evidence.md zapisuje „Allowlist approval — APPROVED 2026-12-16” i „ADR-0002 approval — APPROVED 2026-12-16”. Komentarz właściciela w issue #2 wymienia oba jako PROPOSED/oczekujące. Rozbieżność nie rozstrzygnięta.

**N4 — Rozbieżne liczby C0-03 między raportami.**
`RAPORT_C0-02_C0-03_PL.md` podaje natywny F01-1 p50/p95 `0.021/0.028 ms`; `PILOT-REPORT.md` podaje `0.003/0.005 ms` dla tego samego briefu; `comparison_summary.csv` mierzy co innego (layout_only_geometry_solve 0.43–0.45 ms, inny harness). Surowe pliki rozstrzygają tę rozbieżność: `pilot-raw-projection-results.json` zawiera nowszą próbę na zmaterializowanych drzewach (F01-1 0.021153/0.027761 ms), a `pilot-raw-results.json` wcześniejszą próbę na minimalnym drzewie odtworzonym z nagłówka. `comparison_summary.csv` zawiera osobny pomiar układu geometrii. Każda liczba wymaga wskazania konkretnego przebiegu i zakresu.

**N5 — Kryteria C0-04 niespełnione, a nie zamknięte.**
C0-04 wymaga obserwacji 5 ścieżek onboarding, 5 wywiadów, rzeczywistych kliknięć/czasów/błędów. W repo: 0 obserwacji, 0 wywiadów, 9 pomiarów HTTP (E0), Sketch U. Raport C0-04 poprawnie oznacza kryteria jako niespełnione/częściowe i nie zamyka ich sztucznie — ten stan musi zostać zachowany w aktualizacji issue.

---

## 4. Macierz kryteriów i luk (źródło: acceptance C0-05 w `backlog.json`)

| # | Kryterium (źródło) | Stan | Źródło dowodowe | Luka / do potwierdzenia przez właściciela |
|---|---|---|---|---|
| K-dec-1 | Owner ratifies/refuses native ADR after N0-12 | OTWARTE | `backlog.json` C0-05 acceptance; issue #2 | ADR-0002 zawiera formalną akceptację silnika z 2026-12-16. Tracker wymaga uzgodnienia z tą decyzją i z brakami odbioru M0-04. |
| K-dec-2 | Jawna decyzja web-first vs macOS-first | POTWIERDZONE: WEB-FIRST | `docs/native-engine/EXECUTION.md` pkt 2; `docs/competitive/README.md` „Owner decisions”; `docs/native-engine/README.md` | ADR-0002 i README silnika utrzymują zatwierdzoną bazę web-first. Zmiana na macOS-first wymaga osobnej decyzji i aktualizacji planu. |
| K-dec-3 | Budżet — brak zatwierdzania wydatków | OTWARTE | `docs/competitive/BENCHMARKS.md` (plan budget before running; do not spend/subscribe without approval) | Brak zatwierdzonego budżetu na kredyty AI, person-days, sprzęt testowy; ten pakiet nie zatrudnia wydatków |
| K-dec-4 | Progi (K01…K14) + kontrakt fixture'ów | PROPOZYCJA, NIE WYNIK | `BENCHMARKS.md` (targets, not results); `benchmark-contract.json` (`proposed_targets_not_results`) | Progi to cele, nie pomiary; brak same-host comparator rerunu (`rerunRequired: true`); comparator na innym hoście |
| K-dec-5 | Uznanie rzeczywistej niedostępności (U) | OZNACZONE, NIE ZAMKNIĘTE | `C0-04/onboarding-notes.md` (Sketch U; konto wymagane pen.dev/Penpot/Figma; 0 obserwacji hands-on) | Niedostępność ≠ błąd; nie zamykać kryteriów C0-04 sztucznie |
| K-dec-6 | Warunek dopuszczenia M1 | OTWARTE | `BACKLOG.md` M0-04; `EXECUTION.md` N0-12; issue #2 gate | M1 nie przed zamknięciem M0-04; commit 26ffd92 zawiera już kod M1 (N2) |
| K-dec-7 | Aktualizacja issue #2 bez fikcyjnych zamknięć | DO PRZEDSTAWIENIA | `PROJECT-TRACKER.md` tracking convention | Treść propozycji w sekcji 6 poniżej |

---

## 5. Poprzednio zaakceptowana decyzja silnika — commit `26ffd92` (osobno)

To jest wcześniejsza, scalona na `main` (HEAD) decyzja implementacyjna, nie nowa propozycja tego pakietu.

**Zawartość commitu `26ffd92` („feat: native engine M1-M5 and web Cloud Studio shell”):**
- M1-01: Rust workspace, CI (fmt/clippy/test/wasm/audit), toolchain pin
- M1-02: dokument v1 schema, walidacja, canonical fixture'y
- M1-03: atomic commands, revision history, undo/redo, idempotency
- M1-04: renderer/layout adapter, headless rendering, PNG export, hit test
- M1-05: Cloud Studio shell (Vite+React+TS), five-stage shell, routes, design tokens, accessible controls, responsive drawers, Vitest testy
- deps: allowlist, license notices, source-version register
- CI: `.github/workflows/ci.yml`

**Zmienione pliki (wybrane):** `.github/workflows/ci.yml`, `Cargo.toml`, `Cargo.lock`, `benchmarks/native/Cargo.toml`, `benchmarks/native/Cargo.lock`, `benchmarks/native/N0-02…N0-12-evidence.md`, `benchmarks/native/adapter/*`, `apps/web/*` (package, tsconfig, src, vite).

**Uwaga (napięcie N2):** ten kod M1 znajduje się na main, mimo że M0-04 gate w issue #2 jest BLOCKED i M1-01 zależy od M0-04. Pakiet C0-05 nie rozwiązuje tego napięcia — tylko je odnotowuje. Nie sugeruję usuwania ani scalania niciego.

---

## 6. Co nadal wymaga potwierdzenia przez właściciela (osobno; ja nie podejmuję decyzji)

**a) web-first vs macOS-first.**
Obecna baza to web-first alpha (V3.1, ROADMAP.md M7/M8 dla desktop). Native engine README: „web-first remains; the full desktop/mobile products remain M7/M8. If the owner instead wants native desktop first, this is a roadmap change requiring explicit decision, not a silent assumption.” Właściciel potwierdził **web-first** 2026-12-17, żeby po przygotowaniu alfy móc uruchomić ją live. Desktop pozostaje w planie M7/M8.

**b) Budżet — żadnego zatwierdzania wydatków.**
Ten pakiet nie zatwierdza żadnych wydatków (brak zatwierdzenia person-days, kredytów AI, subskrypcji, sprzętu testowego). Zgodnie z BENCHMARKS.md: „Do not spend or subscribe without approval.” Budżet wymaga osobnej zgody właściciela przed jakimkolwiek wydatkiem.

**c) Progi i kontrakt fixture'ów / uznanie rzeczywistej niedostępności.**
K01…K14 oraz benchmark-contract.json to propozycje celów (targets), nie zmierzone wyniki. Wymagają jawnego zatwierdzenia jako kryteria akceptacji lub odrzucenia. OpenPencil comparator wymaga same-host rerunu (`rerunRequired: true`); obecnie porównanie na różnych hostach (Linux Xeon vs M1 Pro) — brak równej podstawy. Niedostępne dane (Sketch U, konta zablokowane polityką) oznaczam jako U, nie jako błąd, i nie zamykam kryteriów sztucznie.

**d) Warunek dopuszczenia M1.**
M1 może wystartować dopiero po: zamknięciu M0-04 przez formalną decyzję ADR-0002 po N0-12, rozstrzygnięciu N1–N3 oraz potwierdzeniu web-first/macOS-first i budżetu. Obecnie M0-04 jest BLOCKED w issue #2. Brak M1 przed gate'em.

**e) Dokładna propozycja aktualizacji issue #2 bez fikcyjnych zamknięć.**
Właściciel (nie ja) może zaktualizować issue #2 według poniższej treści, bez deklarowania zamknięcia M0-04 ani C0-05:

```
C0-01: DONE — manifest 5 rivali, wersje, plan/region/access/OS/licencja, 18/18 wierszy macierzy, 10 stron HTTP 200. Link: docs/competitive/evidence/C0-01/.
C0-02: DONE z weryfikacją — 24 briefy, 154 stany, 72 akcje, 576 fixture'ów (144 pilot + 432 holdout), hashe SHA-256, validate_hashes.py ALL CHECKS PASSED. Link: docs/competitive/evidence/C0-02/VALIDATION-REPORT.md.
C0-03: DONE jako pilot (6 scen, 390px, rename+odczyt name, wspólny podzbiór węzłów); osobne benchmarki syntetyczne zachowane (harness/native/openpencil_results/comparison_summary.csv), nie są scenariuszem produktowym. Link: docs/competitive/evidence/C0-03/PILOT-REPORT.md.
C0-04: PARTIAL / nie zamknięte — 0 wywiadów, 0 obserwacji hands-on, 9 pomiarów HTTP (E0), Sketch U (macOS tylko, brak licencji), konto wymagane dla pen.dev/Penpot/Figma; niedostępność oznaczona jako U, nie jako niepowodzenie. Link: docs/competitive/evidence/C0-04/onboarding-notes.md.
N0-01…N0-12: dowody techniczne complete (N0-12-evidence.md). Gate ludzkie OTWARTE per issue #2 komentarz właściciela 2026-12-16: allowlist approval PROPOSED, ADR-0002 PROPOSED awaiting decision, M0-04 gate close follows ADR-0002.
M0-04: BLOCKED (pozostaje otwarte) — zależy od N0-12 + C0-05 + formalnej decyzji ADR-0002. Nie deklarować zamknięcia.
M1: nie startuje przed zamknięciem M0-04. Commit 26ffd92 zawiera już kod M1 na main — do rozliczenia przez właściciela, nie domykać gate'u milcząco.
C0-05: właściciel potwierdził web-first 2026-12-17, aby móc uruchomić alfę live. Budżet, progi, zakres odbioru M0 i warunek rozpoczęcia M1 pozostają do rozstrzygnięcia.
```

---

## 7. Rekomendacja procesowa (nie decyzja)

Kolejność działań właściciela:
1. Rozstrzygnąć niespójności N1–N5 (jeden spójny zapis stanu ADR-0002 i M0-04; wyjaśnienie kodu M1 na main przed gate'm; rozbieżne liczby C0-03).
2. Jawna decyzja: web-first (obecna baza) vs macOS-first (osobny ADR + rebaseline).
3. Ratyfikacja lub odrzucenie ADR-0002 po N0-12.
4. Zatwierdzenie budżetu lub jego braku (żadne wydatki nie są przez ten pakiet autoryzowane).
5. Zatwierdzenie lub odrzucenie progów K01…K14 i kontraktu fixture'ów; same-host rerun comparatora przed jakimkolwiek twierdzeniem o wydajności.
6. Aktualizacja issue #2 według sekcji 6e, bez fikcyjnych zamknięć M0-04/C0-05.
7. Dopiero po zamknięciu M0-04 — zezwolenie na start M1-01.

**Podpis:** brak — dokument jest projektem do recenzji, nie wiążącą decyzją właściciela.

---

## Źródła (bezwzględne ścieżki / linki)

- Issue #2 (żywy tracker): https://github.com/whereapp/layouthero/issues/2
- ADR-0002: `docs/adr/0002-native-engine-direction.md`
- AGENTS.md: `.../layouthero/AGENTS.md`
- PROJECT-TRACKER.md: `.../layouthero/PROJECT-TRACKER.md`
- N0-12-evidence.md: `.../layouthero/benchmarks/native/N0-12-evidence.md`
- C0-01 evidence-log.md: `.../layouthero/docs/competitive/evidence/C0-01/evidence-log.md`
- C0-02 VALIDATION-REPORT.md: `.../layouthero/docs/competitive/evidence/C0-02/VALIDATION-REPORT.md`
- C0-03 PILOT-REPORT.md: `.../layouthero/docs/competitive/evidence/C0-03/PILOT-REPORT.md`
- C0-03 RAPORT (pl): `.../layouthero/docs/competitive/evidence/RAPORT_C0-02_C0-03_PL.md`
- C0-04 onboarding-notes.md: `.../layouthero/docs/competitive/evidence/C0-04/onboarding-notes.md`
- competitive backlog.json (C0-05): `.../layouthero/docs/competitive/backlog.json`
- competitive BENCHMARKS.md: `.../layouthero/docs/competitive/BENCHMARKS.md`
- competitive DELIVERY.md: `.../layouthero/docs/competitive/DELIVERY.md`
- competitive README.md: `.../layouthero/docs/competitive/README.md`
- production-plan BACKLOG.md: `.../layouthero/docs/production-plan/BACKLOG.md`
- production-plan README.md: `.../layouthero/docs/production-plan/README.md`
- native-engine EXECUTION.md: `.../layouthero/docs/native-engine/EXECUTION.md`
- native-engine README.md: `.../layouthero/docs/native-engine/README.md`
- native-m0-backlog.json: `.../layouthero/docs/native-engine/native-m0-backlog.json`
- benchmark-contract.json: `.../layouthero/docs/native-engine/benchmark-contract.json`
- Commit `26ffd92`: `git show 26ffd92` w `.../layouthero`

## Aktualizacja po niezależnym przeglądzie

ADR-0002 i dowody N0-12 rozróżniają teraz akceptację kierunku silnika od odbioru M0-04. W C0-04 niedostępność własnych obserwacji i wywiadów jest zapisana jawnie jako U, a HTTP pozostaje oddzielnym pomiarem E0. Najnowszy [przebieg C0-03](../C0-03/equal-input-path-results.json) potwierdza zmianę nazwy i odczyt w sześciu scenach przy 390 px, po 200 prób na silnik i scenę. Snapshoty odczytane z obu silników są zgodne z tym samym wejściem, a kontrole negatywne wykrywają niepoprawnego rodzica i geometrię. Dowód obejmuje ścieżkę od korzenia do wybranego tekstu. Pomiary całego scenariusza, szerokości spoza 390 px oraz porównanie wydajności dla większych scen nadal stanowią osobne części kontraktu. Utrzymujący może zatwierdzić ten zakres jako minimum M0 i zapisać konkretne późniejsze bramki dla pozostałych pomiarów albo utrzymać wymaganie wykonania ich przed M1. Tracker #2 nadal wymaga uzgodnienia z dowodami.
