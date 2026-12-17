# N0-01 — Wymagania i zamrożenie fixture (dowód zadania)

## 1. Interpretacja (potwierdzenie)
- Natywny rdzeń (Rust) owns canonical model, commands/history, layout, display list, hit test, text, quality i exporter IR.
- Web-first pozostaje: pierwszy dostarczony przepływ to lokalny edytor web (WASM), natywne chromy desktop/mobile w M7/M8.
- Brak zależności runtime od OpenPencil ani żadnego cudzego edytora; OpenPencil pozostaje wyłącznie zewnętrznym komparatorem w `benchmarks/m0/openpencil`.

## 2. Zakres i mapowanie ID (zachowane bez zmian)
- Wszystkie 65 ID ekranów V3 / V3.1 zachowane (mapowanie 1:1 do 66? pakietów backlogu — patrz BACKLOG.md).
- Wszystkie 60 pakietów M0–M9 zachowane z oryginalnymi ID i zależnościami topologicalznymi.
- N0-taski mapowane na M0 (patrz `docs/native-engine/milestone-crosswalk.json` i `native-m0-backlog.json`).
- Nie nakłada się na statusy planistyczne JSON — te są historycznymi wartościami domyślnymi, nieライブ postępem.

## 3. Zamrożenie obciążenia i pokrycia funkcji (M0 fixture)
| Cecha | W M0 | Uwaga |
|---|---|---|
| Dokument v1 JSON (manifest, strony, węzły, componenty, tokeny) | tak | wersja formatu, stabilne ID, cykle odrzucane |
| Komendy atomowe (create/update/move/delete node, setLayout/setStyle, batch) | tak | expectedRevision, idempotency, undo/redo |
| Lokalny dysk (JSON roundtrip, atomic write, odzyskiwanie po błędzie zapisu) | tak | brak serwera, brak konta |
| Układ: row/column, gap/padding, fixed/fill/hug, min/max | tak | 500 węzłów, szerokości 320/390/768 |
| Tekst: shaping, łamanie wierszy, cluster/baseline, czcionka Inter pinned | tak | font OFL, hash zarejestrowany |
| Render CPU: display list -> PNG, hit test, clip/transform | tak | Node/Chromium nie wymagane |
| WASM: ten sam rdzeń przez worker, parity JSON/geometrii/PNG | tak | powłoka przeglądarki tylko |
| GPU: wgpu/Vello opcja do oceny, CPU jako autorytet referencyjny | opcjonalnie | N0-09, blok jeśli brak sprzętu |
| AI/MCP, providerzy, eksport HTML/CSS/React, wtyczki hostowe | nie | M3+ / M4+ |

## 4. Protokół porównawczy (benchmark)
- Tożsame fixture (500 węzłów, 20 frame'ów × 25 węzłów, nested row/column, fixed/fill/hug) uruchamiane dla OpenPencil (komparator) i kandydata natywnego na tym samym sprzęcie/back-endzie/podzbiorze funkcji (N0-10).
- Szerokości: 320 / 390 / 768 px; tolerancja geometrii 0,5 CSS px względem oryginału; PNG porównywane RGBA (≤1% pikseli z delta >8, identyczne wymiary).
- Pomiar: cold/warm p95 layout+geometria, render+flush, pamięć (RSS), stres 5k węzłów, 100 próbek po warm-up.
- Raportuje wszystkie nieosiągnięte cele i nieobsługiwane funkcje bez roszczeń o przewagę.

## 5. Wersje i źródła (zamrożone)
- Narzędzia: Rust (pinned toolchain), Cargo.lock, target wasm32-unknown-unknown.
- Czcionka: Inter Regular, SHA-256 zarejestrowana, pełna licencja OFL przed redistribucją.
- Komparator: OpenPencil core 0.19.0-beta.1, pakiety `@open-pencil/*` pinned, commit źródłowy `e3ce9a954c9a9057c633bc6d69e6c0fa872152f1` (prowenienca pakietu-komit nie niezależnie uwierzytelniona).
- Niedozolone w grafie produkcji: żadne pakiety OpenPencil, żaden cudzy silnik edytora, żadne poświadczenia.

## 6. Kryteria akceptacji N0-01
- [ ] Potwierdzona interpretacja rdzeń natywny + web-first
- [ ] Zachowane 65 ID ekranów i 60 pakietów backlogu
- [ ] Zamrożone obciążenie, pokrycie i protokół porównawczy (ten dokument)
- [ ] Decyzja recenzenta zapisana (tracker issue #2)

## 7. Ograniczenia
- To specyfikacja badawcza, nie implementacja production; brak roszczeń o wydajność bez pomiarów.
- M1 nie startuje przed M0-04 i formalną akceptacją ADR-0002 po N0-12.
