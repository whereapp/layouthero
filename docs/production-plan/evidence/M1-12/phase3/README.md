# M1-12 / phase 3 — test tras produktu w Chromium

Powtarzalny test Playwright na zwykłych trasach LayoutHero. Uruchomiony lokalnie na `fix/recovery-ci` (`770903e`) na świeżym, tymczasowym profilu Chromium (`160.0.8195.19`, widok 1440×900). Nie zamyka M1-12 ani K11; to lokalny dowód zachowania tras, nie wynik CI ani kohorty.

## Uruchomienie

Z korzenia repozytorium, z Node 22 i pnpm 9, po zbudowaniu WASM i webu (jak w [M1-12 README](../README.md)):

```sh
pnpm --filter web run build
node docs/production-plan/evidence/M1-12/phase3/walkthrough.mjs
```

Skrypt serwuje `apps/web/dist` lokalnie na `127.0.0.1` z losowym portem, tworzy świeży `user-data-dir` i usuwa go po przebiegu, a także zapisuje [report.json](report.json) oraz screenshoty w [screenshots/](screenshots/). `ok: true` w raporcie znaczy, że skrypt doszedł do końca bez błędów sieci stron; nie znaczy, że każdy punkt produktu przeszedł. Wynik zbiorczy 24 punktów: **16 passed, 4 partial, 1 failed, 2 placeholder, 1 unavailable**.

Test używa wyłącznie jednego syntetycznego pliku wejściowego: PNG 24×16 (jednolite magenta `255,0,255,255`, 87 bajtów, SHA-256 `16fbf15b…7e388f`), wygenerowanego w locie w katalogu tymczasowym. To dane wejściowe do normalnego Import wizarda z podanym pochodzeniem, nie dowód przepływu tras ani dane projektu użytkownika.

## Wyniki 24 punktów

| # | Punkt | Wynik | Rzeczywisty przebieg i dowód |
|---|---|---|---|
| 1 | load | passed | `/projects`, nagłówek „Projekty”, pusty stan na świeżym profilu, bez konta. [01-projects-empty.png](screenshots/01-projects-empty.png) |
| 2 | create project/page | partial | Projekt „Phase 3 Walkthrough” utworzony offline; `/plan` i `/design/overview` z jedną domyślną stroną, rewizja 1. Brak UI tworzenia, zmiany nazwy lub przełączania stron; jedyny kontrol z „page” to `Fit page`. |
| 3 | create frame | passed | `Frame 1` z paska narzędzi i Enter na płótnie; rewizja 2, `Renderer ready.`. [02-design-created-frame.png](screenshots/02-design-created-frame.png) |
| 4 | create text | passed | `Nagłówek testowy`: treść „Zażółć gęślą jaźń”, rozmiar 28; utworzenie rew. 5, edycja rew. 8, niezerowe piksele płótna. |
| 5 | create shape | passed | Prostokąt 1 (rew. 3) i Elipsa 1 (rew. 4) przez przeciąganie na płótnie. Przycisk `Shape` jest celowo wyłączony (`Other shape editing is not part of this canvas.`). |
| 6 | create image | partial | Import syntetycznego PNG: `Valid PNG 24x16, 87 bytes.`, asset `asset-16fbf15b`, panel Assets pokazuje `image/png • 87 B 24×16`, `Place` dodał drugi węzeł image (rew. 10). Próbka piksela `[32,28]` = biały `[255,255,255,255]` zamiast magenta: renderer WASM nie maluje węzłów image. |
| 7 | move | passed | Przeciągnięcie Prostokąta 1 o ok. +40/+20 px świata; granice i rewizja 11 się zmieniły. |
| 8 | resize | passed | Przeciągnięcie wschodniego uchwytu zaznaczenia: szerokość +66,39; rewizja 12. |
| 9 | properties | passed | Inspector: nazwa `Karta hero`, X=20, Y=260, szerokość 180, wysokość 96, obecny kontrol wypełnienia; rewizje 13–17, granice zaznaczenia zgodne. |
| 10 | layers | passed | 6 warstw, zaznaczenie `aria-selected=true`; `Na wierzch` przenosi `Karta hero` na koniec listy (rew. 18). |
| 11 | auto-layout | partial | Kontrolki Auto Layout ustawiły `Frame 1` na grid: kolumny 3, odstęp 12, padding góra 16 (rew. 22). Ramka nie ma dzieci, a UI nie daje tutaj reparent/parent-picker, więc przepływu dzieci przy szerokościach nie dało się obserwować. |
| 12 | components | passed | Utworzono komponent `Karta komponentu` (grupa `Karty`), dodano oś `size` (`sm`, `lg`), wstawiono instancję, Inspector pokazuje źródło/ID/liczbę instancji, zmiana wariantu na `lg` działa (rew. 26). [03-components-variant.png](screenshots/03-components-variant.png) Uwaga: przycisk `Wstaw instancję` nie dał się kliknąć myszą na 1440 (panel Library 170 px przycina przycisk, przechwytuje Canvas); zadziałało focus + Enter. |
| 13 | tokens | passed | Utworzono kolor `brand.accent` `#0f766e` (rew. 27); panel pokazuje token, kontrast 5.20:1 (AA) / 8.19:1 (AAA). [04-color-token.png](screenshots/04-color-token.png) |
| 14 | responsive | passed | Przyciski 320/390/768/1440 zmieniają tylko rozmiar renderu (bitmapy 320×180, 390×219, 768×432, 1440×810); dokument i rewizja 27 bez zmian. To podgląd szerokości w edytorze, bez ramki urządzenia i bez osobnej trasy. |
| 15 | undo | passed | `Cofnij` cofa utworzenie tokenu: rew. 27→28, token znika, komunikat „Cofnięto. Nowa rewizja 28.”. |
| 16 | redo | passed | `Ponów` przywraca token: rew. 28→29, komunikat „Ponowiono. Nowa rewizja 29.”. |
| 17 | save | passed | Status „Zapisano lokalnie”, `Zapisz` wyłączony. UI pokazuje „Ostatnia trwała rewizja: 18” (rewizja checkpointu magazynu), a rewizja dokumentu na płótnie to 29; po przeładowaniu dokument wraca jako 29. |
| 18 | reopen | passed | Po reloadzie rewizja 29, wszystkie 7 warstw, token i komponent obecne; otwarcie z listy projektów na `/design/overview` działa, `Cofnij` jest aktywne (historia z RS03). [05-design-reopened.png](screenshots/05-design-reopened.png) |
| 19 | export .lhproj | passed | Pobrany `Phase_3_Walkthrough.lhproj` (5925 B, 3 wpisy): `document.json` z 7 węzłami, tokenem i komponentem, `manifest.json` i asset PNG. |
| 20 | import .lhproj | failed | Import do nowego pustego projektu pokazuje w pamięci dokument rew. 29 i warstwy (`Imported .lhproj: Phase 3 Walkthrough (1 assets)`), ale po reloadzie wraca pusty projekt rew. 1. `onImportLhproj` woła tylko `setDocument`, bez zapisu do sesji/DocumentStore — przepływ jest odłączony. [06-import-before-reload.png](screenshots/06-import-before-reload.png), [07-import-after-reload.png](screenshots/07-import-after-reload.png) |
| 21 | Review | placeholder | `/review` to 3 statyczne karty (`Quality audit`, `Findings`, `Approvals`) i 0 kontrolek; brak listy wyników, kontroli jakości i zatwierdzeń. [08-review.png](screenshots/08-review.png) |
| 22 | AI proposal | unavailable | `/review` nie ma kontrolek zatwierdzania; `/settings/connections` ma karty `Custom provider` i `MCP server` z wyłączonymi `Configure`/`Manage`. Brak UI propozycji AI; 0 wywołań AI i 0 żądań zewnętrznych. [10-connections.png](screenshots/10-connections.png) |
| 23 | code export | placeholder | `/deliver` to 3 statyczne karty (`Inspect & code`, `Export`, `Diagnostics`) i 0 kontrolek; brak przycisku/pobierania HTML/CSS/React/SVG na trasie. [09-deliver.png](screenshots/09-deliver.png) |
| 24 | Preview | partial | Brak osobnej trasy/trybu Preview i czystego podglądu pełnej strony; istnieją tylko wewnętrzne przyciski szerokości 320/390/768/1440 w edytorze (sprawdzone w punkcie 14). |

## Luki, placeholdery i obserwacje

- **Najwcześniejsza gotowa zależnościowo luka w zakresie M1:** brak UI zarządzania stronami projektu (utworzenie, zmiana nazwy, przełączenie) na normalnych trasach; projekt ma tylko stronę domyślną. To konkretna luka przepływu `create project/page`, niezależna od K11. Poza tym lokalne punkty M1 przeszły; M1-12 pozostaje zablokowane przez K11 (kohorta 12 osób lub zgoda opiekuna), wynik GitHub Actions i podpis opiekuna.
- **Po M1, pierwsza konkretna luka zależnościowa:** import `.lhproj` w M2-02 jest tylko widokiem w pamięci i ginie po reloadzie. Kolejna: renderer WASM nie maluje obrazów (M2-02/C2-04) mimo poprawnego importu i warstw image.
- **UI komponentów:** panel Library ma 170 px i przycina zawartość; przycisk `Wstaw instancję` był przykryty przez Canvas i wymagał klawiatury. To luka layoutu M2-04/M1-05 dostępna do naprawy bez bramek.
- **Auto Layout:** sterowanie właściwościami działa, ale brak reparent/parent-picker w tym przepływie uniemożliwia sprawdzenie przepływu dzieci; M2-01 pozostaje niezweryfikowane w tym teście.
- **Placeholdery/unavailable:** Review i Deliver to statyczne karty bez akcji; AI i Connections są wyłączone; brak osobnego Preview. Nic nie zostało zasymulowane ani zastąpione mockiem.
- **Bezpieczeństwo:** brak konta, brak wysyłki danych projektu, 0 zewnętrznych żądań, 0 błędów konsoli/błędów strony, 0 wywołań płatnego/zewnętrznego AI, brak publikacji.

## Nieprzetestowane

- Tworzenie, zmiana nazwy i przełączanie stron w UI — brak takiej kontrolki na trasach; nie symulowano.
- Przepływ dzieci Auto Layout przy 320/390/768/1440 — ramka bez dzieci i brak UI zmiany rodzica.
- Piksele obrazu z renderera natywnego/WASM — renderer nie maluje węzłów image; problem odnotowany jako wynik, nie brak danych.
- Konfiguracja providera AI, generowanie/zatwierdzanie/cofanie propozycji — `Configure`/`Manage` wyłączone, brak UI propozycji; nie wysłano żadnych żądań.
- Akcje quality audit/findings/approvals i code export — trasy mają statyczne karty i 0 kontrolek.
- Osobny tryb/trasa Preview — brak punktu wejścia; sprawdzono tylko wewnętrzne szerokości.

## Zakres i pliki

- [walkthrough.mjs](walkthrough.mjs) — skrypt Playwright (uruchamialny dowód).
- [report.json](report.json) — pełny raport z rzeczywistymi wartościami, rewizjami, próbkami pikseli, listą `pointerBlockedControls` i `untested`.
- [screenshots/](screenshots/) — 10 screenshotów z prawdziwego Chromium.
- Powiązanie w audycie: [M0-M9-AUDIT.md](../M0-M9-AUDIT.md).
- Dwa wcześniej zmodyfikowane pliki parity (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`) pozostały nietknięte i nie są częścią commita.
