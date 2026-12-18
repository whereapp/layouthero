# LayoutHero V4 · plan wykonania

[Status, blokady i dowody w #2](https://github.com/whereapp/layouthero/issues/2) · [Katalog bazowy](../V4.md) · [Warunki produkcyjne](../backlog.json) · [Metryki K01–K14](../../competitive/BENCHMARKS.md) · [Odbiór PR](../HANDOFF.md)

Wersja z 18 grudnia 2026 rozszerza 120 dotychczasowych pozycji i 20 pomysłów o 180 kart. Łącznie 320 identyfikatorów. Część kart rozbija ten sam wynik na implementację, bezpieczeństwo i odbiór. Szacuj wyłącznie pozostałą pracę po sprawdzeniu dowodów. Nie sumuj estymat rodziców i dzieci. Numeracja M, C, N i wcześniejsze ID pozostają w mocy.

| Pakiet | Karty | Rola prowadząca |
|---|---:|---|
| [ED · Edytor i narzędzia precyzyjne](ED.md) | 35 | Frontend i grafika |
| [PF · Silnik, renderowanie i szybkość](PF.md) | 25 | Rust, WASM i wydajność |
| [RS · Zapis, odzyskiwanie i zgodność plików](RS.md) | 20 | Model dokumentu i pamięć trwała |
| [DS · Design System i biblioteki](DS.md) | 15 | Rdzeń i biblioteka UI |
| [AI · AI, MCP i zgodność z kodem](AI.md) | 20 | Integracje i jakość |
| [CL · Cloud, organizacje i rozliczenia](CL.md) | 30 | Backend i operacje |
| [SE · Bezpieczeństwo, prawa i wydania](SE.md) | 15 | Bezpieczeństwo i właściciel produktu |
| [GO · Dostępność, społeczność i premiera](GO.md) | 20 | Produkt, QA i utrzymanie |

## Najbliższe prace

Stan bazowy to [main po #5, #7 i #6](https://github.com/whereapp/layouthero/tree/32b15b87b6171d73335e6efc88b7fd67ed05ebea). Przed pracą odczytaj najnowszy komentarz i opis #2. Lokalne zmiany M2 zgłoszone w trackerze wymagają odnalezienia gałęzi lub SHA i porównania z kodem. Nie zastępuj nieopublikowanych prac równoległą implementacją.

| Kolejność | Odpowiedzialność i wynik | Kiedy przejść dalej |
|---|---|---|
| 1 · Odbiór M1 | QA i właściciel odtwarzają M1-12.01 na scalonym kodzie oraz [GO01](GO.md#go01). Zachować informację o ograniczeniu historii w [raporcie M1](../../competitive/evidence/C1-06/README.md). | Dowód ścieżki, wyniki K11 lub jawne odstępstwo oraz decyzja o M1-12 i C1-06 w #2. Samo scalenie nie zamyka etapu. |
| 2A · Układ | Rust odtwarza podwójne odjęcie paddingu [PF01](PF.md#pf01) i niezależną geometrię [PF02](PF.md#pf02). Następnie M2-01.03 z nagłówkiem Forma. | CLI i WASM zgodne w każdej szerokości. Pierwszy test musi wykazać błąd na wadliwym przykładzie. |
| 2B · Zasoby | Zespół zapisu weryfikuje istniejące IndexedDB v2, następnie [RS07](RS.md#rs07) → [RS10](RS.md#rs10) → [PF20](PF.md#pf20). | Czysty profil otwiera plik bez sieci, obrazy są widoczne. Próba uszkodzonej paczki nie zmienia katalogu. |
| 2C · Tokeny | [DS01](DS.md#ds01) → DS02 → DS03. Po układzie i tokenach DS05, DS07, DS09 i M2-04. | Wariant zachowuje nadpisania po przełączeniu trybu. Import aliasu cyklicznego odmówiony bez mutacji. |
| 3 · Szablony | Dopiero po M2-01, M2-02 i M2-04 zakończ M2-05. Następnie [PF21](PF.md#pf21), [DS14](DS.md#ds14) i C2-05. | Komplet dowodów dla 3 szablonów × 3 szerokości, pozostałych szerokości kontraktowych, klawiatury i odtworzenia. |
| 4 · AI i eksport | M3-01…09 wraz z C3, potem M4 z C4. Dla uszkodzonej sceny zastosuj [AI13](AI.md#ai13) niezależnie od opcjonalnej naprawy AI14. | Test odmowy, anulowania, cofnięcia i kompletna paczka uruchomiona w czystym środowisku. |
| 5 · Alfa | M5, C5, K07–K13 w obowiązującym zakresie. Sprawdź [PF25](PF.md#pf25), [RS13](RS.md#rs13), [SE02](SE.md#se02), [GO15](GO.md#go15) i [GO17](GO.md#go17). | Raport usterek, zatwierdzone wyjątki, próba rollbacku, osobna decyzja o publikacji. |
| 6 · Beta i kolejne platformy | M6 z C6, w tym [GO14](GO.md#go14), następnie M7–M9 i odpowiednie C7. | Każdy deklarowany system i kanał dystrybucji ma osobny wynik. Nie reklamuj usług w fazie koncepcji. |

2A–2C są równoległymi strumieniami po spełnieniu zależności. Przed zamknięciem M1 można przygotować przykłady, pomiary i przegląd trwających prac. Zachowaj porządek zależności właściwych C/N, w tym C2-04 po C2-01 i C2-03. Profil bazowy PF04 warto zebrać przed zmianami renderera, pełny odbiór pozostaje w M5-04.

## Jak odczytać kartę

- **Pakiet M** określa obszar integracji i jego wymagania. Wymaga oznacza dodatkowe warunki dla karty. Obowiązują zależności rodzica z backlog.json i przypisane kryteria C/N. Wykonanie karty nie wymaga wcześniejszego zamknięcia jej własnego rodzica. Jeśli rodzic jest już odebrany, sprawdź różnicę w V4. Nie otwieraj go automatycznie.
- **P0** oznacza ryzyko utraty danych, bezpieczeństwa albo podstawowego odbioru w danym zakresie. **P1** to główne rozszerzenia jakości lub funkcji. **P2** to opcje po walidacji potrzeby. Kolejność zależności jest nadrzędna. Jeżeli P0 wymaga P1, najpierw przygotuj minimalny warunek z P1.
- **M1, Alfa, Beta, Później** wskazują sugerowany moment integracji. **Rozwój** to rezerwa edytora. **Cloud** ma osobną decyzję biznesową, również przy P0. Przypisanie do M6-08/09 wskazuje punkt integracji, nie dodaje opłat do wymagań bety. Dla składników CL potrzebnych do pierwotnego zakresu M6 obowiązuje podstawowy test organizacji i współpracy. Wariant płatny, realny hosting i koszty pozostają osobne.
- **Dowód** dołącz w PR pod ID karty. Podaj SHA, wersje narzędzi, sprzęt, dane wejściowe, kroki, oczekiwanie, wynik, ograniczenia i odnośnik do artefaktu. Zmienione polecenia sprawdź po undo, redo i otwarciu, z uwzględnieniem jawnego zakresu trwałości. Błąd ma zachować ostatnią poprawną treść. Dla UI uwzględnij klawiaturę, fokus, motywy, rozmiary, brak danych, ładowanie i błąd. Weryfikuj dane syntetyczne bez kluczy i projektów klientów.
- **Czas i budżet** ustalaj przed startem karty na podstawie kodu. Parametry dodatkowe, w tym 500 ms i 5 s w RS01, są propozycją do pomiaru. Zachowaj progi z [QUALITY](../QUALITY.md) i K01–K14. Dla luki lub nieznanej wartości zapisz brak pomiaru. Obecny plan nie zmienia automatycznie kryteriów zatwierdzonych w trzech backlogach.

## Wspólne przykłady i unikanie duplikatów

1. **Forma**. Dwa dokumenty z tekstem „Przedmioty, które zmieniają przestrzeń”, tym samym fontem i opisem. W układzie pionowym dół nagłówka plus gap musi zmieścić się przed opisem. W wersji z błędną stałą pozycją zostaw kolizję celowo do testu Review. Porównaj 320, 390, 768, 1024 i 1440 px. Dołącz metryki fontu, aby wykluczyć zmianę łamania przez zamiennik.
2. **Archiwum**. Projekt z dwiema stronami, wspólnym PNG, SVG, aliasem, wariantem i nadpisaniem. Wykonaj niezależne kopie z błędnym hashem, brakującym obrazem i nowszą wersją formatu. Nie wykorzystuj magazynu źródłowego podczas testu odczytu. Do czasu wdrożenia komponentów wykonaj podzbiór i podaj pominięcia.
3. **Historia**. M1 raportuje cofanie w sesji. Docelowy test M1-12.01 obejmuje dodatkowo RS03 po wznowieniu. Prowadź dwa osobne wyniki. M1-10.02 i RS04 dotyczą nazwanych rewizji, odrębnych od stosu komend.
4. **Rezerwa**. Dla X.05 użyj AI14, X.06 → GO04 plus audyt treści projektu, X.11 → CL14, X.14 → ED35 plus osie fontu, X.15 → ED21–ED27, X.18 → GO19, X.19 → GO20, X.20 → AI17. Przy odbiorze wskaż ten sam dowód tam, gdzie kryteria są wspólne. Zachowaj istniejące wymagania wykraczające poza szczegóły karty.
5. **Powiązane usługi**. CL23 wymaga AI04, dopiero po przyjęciu modelu kosztowego. SE04 jest potrzebne przed osobnym licencjonowaniem. CL30 wymaga działającej społeczności i osobnej decyzji o rozliczeniach. Żadne zadanie nie upoważnia do wysyłania zaproszeń, publikacji, przetwarzania danych użytkowników ani uruchamiania płatności.

## Dodawanie pracy

Wybierz kolejny wolny numer w odpowiednim pliku. Dodaj nagłówek i pięć pól jak w ED01. Zaktualizuj liczby w indeksie. Wymagania dodatkowe linkuj bezpośrednio do kart. Uruchom `python3 docs/production-plan/check_v4.py`. W przypadku zmiany formalnego zakresu uzgodnij ją z właścicielem i zmień także nadrzędne wymagania. Zachowaj poprzednie ID oraz jeden rejestr statusu w #2.

Przykład wpisu do #2 po pracy nad kartą

> PF01 · M2-01 / C2-01 · PR i SHA … · przypadki 320/390 … · wyniki przed i po … · test cofania … · dowody … · otwarta luka … · następny krok PF02.

## Indeks kart

| Karta | Zakres | Pakiet | Priorytet | Etap | Dodatkowe wymagania |
|---|---|---|---|---|---|
| [ED01](ED.md#ed01) | Schowek strukturalny | M1-09 | P1 | Alfa | — |
| [ED02](ED.md#ed02) | Wklejanie między plikami | M2-02 | P1 | Alfa | ED01 |
| [ED03](ED.md#ed03) | Schowek systemowy | M2-02 | P1 | Alfa | — |
| [ED04](ED.md#ed04) | Kopiowanie stylu | M2-03 | P1 | Alfa | — |
| [ED05](ED.md#ed05) | Wklej w miejscu | M1-09 | P1 | Alfa | ED01 |
| [ED06](ED.md#ed06) | Inteligentne powielanie | M1-09 | P1 | Rozwój | — |
| [ED07](ED.md#ed07) | Seryjna zmiana nazw | M1-09 | P1 | Rozwój | — |
| [ED08](ED.md#ed08) | Znajdź i zamień | M1-09 | P1 | Rozwój | — |
| [ED09](ED.md#ed09) | Nieskończone płótno | M1-08 | P1 | Rozwój | — |
| [ED10](ED.md#ed10) | Minimapa | M1-08 | P2 | Rozwój | ED09 |
| [ED11](ED.md#ed11) | Głęboki wybór | M1-08 | P1 | Rozwój | — |
| [ED12](ED.md#ed12) | Zaznaczanie kierunkowe | M1-08 | P1 | Rozwój | — |
| [ED13](ED.md#ed13) | Przyciąganie do pikseli | M6-10 | P1 | Beta | — |
| [ED14](ED.md#ed14) | Podgląd pikselowy | M6-10 | P2 | Beta | — |
| [ED15](ED.md#ed15) | Widok konturów | M6-10 | P1 | Beta | ED11 |
| [ED16](ED.md#ed16) | Siatki układu | M2-01 | P1 | Alfa | — |
| [ED17](ED.md#ed17) | Siatka linii bazowych | M2-03 | P1 | Alfa | ED16 |
| [ED18](ED.md#ed18) | Strony i sekcje | M1-09 | P1 | Alfa | — |
| [ED19](ED.md#ed19) | Przenoszenie między dokumentami | M2-02 | P1 | Alfa | ED18, ED02 |
| [ED20](ED.md#ed20) | Obszary eksportu | M4-02 | P1 | Alfa | — |
| [ED21](ED.md#ed21) | Gradient liniowy i radialny | M6-10 | P1 | Beta | — |
| [ED22](ED.md#ed22) | Gradient kątowy | M6-10 | P2 | Beta | ED21 |
| [ED23](ED.md#ed23) | Stos obrysów | M6-10 | P1 | Beta | — |
| [ED24](ED.md#ed24) | Wiele wypełnień | M6-10 | P1 | Beta | — |
| [ED25](ED.md#ed25) | Cień wewnętrzny i zewnętrzny | M6-10 | P1 | Beta | — |
| [ED26](ED.md#ed26) | Rozmycie tła | M6-10 | P2 | Beta | — |
| [ED27](ED.md#ed27) | Tryby mieszania | M6-10 | P1 | Beta | ED24 |
| [ED28](ED.md#ed28) | Maski alfa i wektorowe | M6-10 | P1 | Beta | — |
| [ED29](ED.md#ed29) | Operacje logiczne bez spłaszczenia | M6-10 | P1 | Beta | — |
| [ED30](ED.md#ed30) | Sieci wektorowe | M6-10 | P2 | Beta | — |
| [ED31](ED.md#ed31) | Operacje na krzywych | M6-10 | P1 | Beta | — |
| [ED32](ED.md#ed32) | Korekcja zdjęć | M6-10 | P2 | Beta | — |
| [ED33](ED.md#ed33) | Niezależne narożniki | M6-10 | P1 | Beta | — |
| [ED34](ED.md#ed34) | Edycja IME i zaznaczeń | M1-09 | P0 | Alfa | — |
| [ED35](ED.md#ed35) | Skład wielojęzyczny | M6-10 | P1 | Beta | ED34 |
| [PF01](PF.md#pf01) | Zagnieżdżone Fill | M2-01 | P0 | Alfa | — |
| [PF02](PF.md#pf02) | Niezależna geometria | M2-01 | P0 | Alfa | PF01 |
| [PF03](PF.md#pf03) | Przyrostowy układ | M2-01 | P0 | Alfa | PF02 |
| [PF04](PF.md#pf04) | Koszt JS ↔ WASM | M5-04 | P0 | Alfa | — |
| [PF05](PF.md#pf05) | Bufor obrazu | M5-04 | P0 | Alfa | PF04 |
| [PF06](PF.md#pf06) | Przesyłanie zmian | M5-04 | P1 | Alfa | PF04 |
| [PF07](PF.md#pf07) | Brudne prostokąty | M5-04 | P1 | Alfa | PF04 |
| [PF08](PF.md#pf08) | Odrzucanie poza widokiem | M5-04 | P1 | Alfa | PF07 |
| [PF09](PF.md#pf09) | Cache tekstu | M5-04 | P1 | Alfa | PF04 |
| [PF10](PF.md#pf10) | Cache geometrii | M5-04 | P1 | Alfa | PF04 |
| [PF11](PF.md#pf11) | Kolejkowanie klatek | M5-04 | P0 | Alfa | PF04 |
| [PF12](PF.md#pf12) | Budżet interakcji K07 | M5-04 | P0 | Alfa | PF11 |
| [PF13](PF.md#pf13) | Skala edytora | M5-04 | P1 | Alfa | PF12 |
| [PF14](PF.md#pf14) | Wirtualizacja warstw | M5-04 | P1 | Alfa | PF13 |
| [PF15](PF.md#pf15) | Limity K12 | M5-04 | P0 | Alfa | PF04 |
| [PF16](PF.md#pf16) | Wycieki zasobów | M5-04 | P0 | Alfa | PF15 |
| [PF17](PF.md#pf17) | Utrata GPU | M5-04 | P0 | Alfa | — |
| [PF18](PF.md#pf18) | Zgodność CPU i GPU | M5-04 | P1 | Alfa | PF17 |
| [PF19](PF.md#pf19) | Zmiana monitora | M5-04 | P1 | Alfa | — |
| [PF20](PF.md#pf20) | Render z archiwum | M2-02 | P0 | Alfa | — |
| [PF21](PF.md#pf21) | Trzy szerokości po imporcie | M2-06 | P0 | Alfa | PF20, PF02 |
| [PF22](PF.md#pf22) | Dekodowanie zdjęć | M5-04 | P1 | Alfa | PF15 |
| [PF23](PF.md#pf23) | Obliczenia w tle | M5-04 | P1 | Alfa | PF11 |
| [PF24](PF.md#pf24) | Gesty platformowe | M5-04 | P0 | Alfa | PF12 |
| [PF25](PF.md#pf25) | Regresje wydajności | M5-04 | P0 | Alfa | PF12, PF15 |
| [RS01](RS.md#rs01) | Granica autosave | M1-06 | P0 | Alfa | — |
| [RS02](RS.md#rs02) | Dziennik operacji | M1-06 | P0 | Alfa | RS01 |
| [RS03](RS.md#rs03) | Cofanie po restarcie | M1-10 | P0 | Alfa | RS02 |
| [RS04](RS.md#rs04) | Rozgałęzienie historii | M1-10 | P1 | Alfa | RS03 |
| [RS05](RS.md#rs05) | Kompakcja historii | M1-06 | P1 | Alfa | RS02 |
| [RS06](RS.md#rs06) | Stara karta | M1-06 | P0 | Alfa | RS02 |
| [RS07](RS.md#rs07) | Pełne .lhproj | M2-02 | P0 | Alfa | — |
| [RS08](RS.md#rs08) | Migracje formatu | M2-02 | P0 | Alfa | RS07 |
| [RS09](RS.md#rs09) | Nowszy format | M2-02 | P0 | Alfa | RS07 |
| [RS10](RS.md#rs10) | Atomowy import | M2-02 | P0 | Alfa | RS07 |
| [RS11](RS.md#rs11) | Współdzielone zasoby | M2-02 | P0 | Alfa | RS10 |
| [RS12](RS.md#rs12) | Brak miejsca | M1-06 | P0 | Alfa | RS01 |
| [RS13](RS.md#rs13) | Testy awarii K08 | M5-04 | P0 | Alfa | RS03, RS10 |
| [RS14](RS.md#rs14) | Pełna sesja offline | M5-01 | P0 | Alfa | RS07 |
| [RS15](RS.md#rs15) | Aktualizacja cache | M5-01 | P0 | Alfa | RS14 |
| [RS16](RS.md#rs16) | Awaria widoku | M5-01 | P0 | Alfa | RS12 |
| [RS17](RS.md#rs17) | Zgodność magazynu | M5-04 | P0 | Alfa | RS14 |
| [RS18](RS.md#rs18) | Bezpieczny zapis desktopowy | M7-02 | P0 | Później | RS08 |
| [RS19](RS.md#rs19) | Kanały aktualizacji | M7-02 | P0 | Później | RS18 |
| [RS20](RS.md#rs20) | Przerwanie mobilne | M8-02 | P0 | Później | RS03 |
| [DS01](DS.md#ds01) | Typy tokenów | M2-03 | P0 | Alfa | — |
| [DS02](DS.md#ds02) | Dziedziczenie trybów | M2-03 | P0 | Alfa | DS01 |
| [DS03](DS.md#ds03) | Wymiana tokenów | M2-03 | P1 | Alfa | DS01 |
| [DS04](DS.md#ds04) | Scalanie kolekcji | M2-03 | P1 | Alfa | DS03 |
| [DS05](DS.md#ds05) | Właściwości komponentów | M2-04 | P1 | Alfa | — |
| [DS06](DS.md#ds06) | Sloty | M2-04 | P1 | Alfa | DS05 |
| [DS07](DS.md#ds07) | Zagnieżdżone instancje | M2-04 | P1 | Alfa | DS05 |
| [DS08](DS.md#ds08) | Instance swap | M2-04 | P1 | Alfa | DS07 |
| [DS09](DS.md#ds09) | Graf zależności | M2-04 | P0 | Alfa | DS07 |
| [DS10](DS.md#ds10) | Duplikaty biblioteki | M4-01 | P1 | Alfa | DS09 |
| [DS11](DS.md#ds11) | Wersje biblioteki | M2-04 | P1 | Alfa | DS09 |
| [DS12](DS.md#ds12) | Wycofywanie komponentu | M2-04 | P1 | Alfa | DS11 |
| [DS13](DS.md#ds13) | Migracja instancji | M2-04 | P1 | Alfa | DS12, DS08 |
| [DS14](DS.md#ds14) | Macierz komponentu | M2-06 | P0 | Alfa | DS05 |
| [DS15](DS.md#ds15) | Spójność z kodem | M6-06 | P1 | Beta | DS11 |
| [AI01](AI.md#ai01) | Model lokalny | M3-03 | P0 | Alfa | — |
| [AI02](AI.md#ai02) | Podgląd kontekstu | M3-04 | P0 | Alfa | — |
| [AI03](AI.md#ai03) | Budżet kontekstu | M3-04 | P1 | Alfa | AI02 |
| [AI04](AI.md#ai04) | Koszt zadania | M3-04 | P0 | Alfa | AI03 |
| [AI05](AI.md#ai05) | Wznowienie przebiegu | M3-04 | P0 | Alfa | AI04 |
| [AI06](AI.md#ai06) | Walidacja operacji | M3-05 | P0 | Alfa | — |
| [AI07](AI.md#ai07) | Zależności propozycji | M3-05 | P0 | Alfa | AI06 |
| [AI08](AI.md#ai08) | Pochodzenie kontekstu | M3-06 | P0 | Alfa | AI02 |
| [AI09](AI.md#ai09) | Pamięć decyzji | M6-11 | P1 | Beta | AI02 |
| [AI10](AI.md#ai10) | Konflikt z briefem | M6-11 | P1 | Beta | AI09 |
| [AI11](AI.md#ai11) | Równoległe kierunki | M6-11 | P1 | Beta | AI07 |
| [AI12](AI.md#ai12) | Wielu agentów | M6-11 | P2 | Beta | AI11, AI04 |
| [AI13](AI.md#ai13) | Audyt przy edycji | M4-01 | P1 | Alfa | — |
| [AI14](AI.md#ai14) | Bezpieczna korekta | M4-01 | P1 | Alfa | AI13 |
| [AI15](AI.md#ai15) | Kod do projektu | M9-02 | P1 | Później | — |
| [AI16](AI.md#ai16) | Projekt do istniejącego kodu | M6-06 | P1 | Beta | DS15 |
| [AI17](AI.md#ai17) | Weryfikacja implementacji | M9-02 | P1 | Później | AI15, AI16 |
| [AI18](AI.md#ai18) | Porównanie modeli | M6-11 | P1 | Beta | AI04 |
| [AI19](AI.md#ai19) | Test klienta zewnętrznego | M3-07 | P0 | Alfa | AI08 |
| [AI20](AI.md#ai20) | Usuwanie pamięci projektu | M6-11 | P1 | Beta | AI09 |
| [CL01](CL.md#cl01) | Granice usług | M6-08 | P0 | Cloud | — |
| [CL02](CL.md#cl02) | Konta | M6-08 | P0 | Cloud | CL01 |
| [CL03](CL.md#cl03) | Odzyskanie konta | M6-08 | P0 | Cloud | CL02 |
| [CL04](CL.md#cl04) | MFA | M6-08 | P0 | Cloud | CL03 |
| [CL05](CL.md#cl05) | Urządzenia | M6-08 | P0 | Cloud | CL02 |
| [CL06](CL.md#cl06) | Organizacje | M6-08 | P0 | Cloud | CL02 |
| [CL07](CL.md#cl07) | Własność zespołu | M6-08 | P0 | Cloud | CL06 |
| [CL08](CL.md#cl08) | Region i lokalizacja | M6-08 | P0 | Cloud | CL06 |
| [CL09](CL.md#cl09) | Pierwsza synchronizacja | M6-09 | P0 | Cloud | CL08, RS07 |
| [CL10](CL.md#cl10) | Kolejka offline | M6-09 | P0 | Cloud | CL09 |
| [CL11](CL.md#cl11) | Konflikt współpracy | M6-09 | P0 | Cloud | CL10 |
| [CL12](CL.md#cl12) | Magazyn obiektów | M6-09 | P0 | Cloud | CL09 |
| [CL13](CL.md#cl13) | Kopie chmurowe | M6-09 | P0 | Cloud | CL12 |
| [CL14](CL.md#cl14) | Dostęp gościa | M6-09 | P1 | Cloud | CL06 |
| [CL15](CL.md#cl15) | Akceptacje | M6-09 | P1 | Cloud | CL14 |
| [CL16](CL.md#cl16) | Uprawnienia planu | M6-08 | P1 | Cloud | CL06 |
| [CL17](CL.md#cl17) | Rozpoczęcie subskrypcji | M6-08 | P1 | Cloud | CL16 |
| [CL18](CL.md#cl18) | Zdarzenia rozliczeń | M6-08 | P0 | Cloud | CL17 |
| [CL19](CL.md#cl19) | Miejsca i proporcje | M6-08 | P1 | Cloud | CL18 |
| [CL20](CL.md#cl20) | Faktury i korekty | M6-08 | P1 | Cloud | CL18 |
| [CL21](CL.md#cl21) | Nieudana płatność | M6-08 | P1 | Cloud | CL18 |
| [CL22](CL.md#cl22) | Rezygnacja i eksport | M6-08 | P0 | Cloud | CL21 |
| [CL23](CL.md#cl23) | Kredyty AI | M6-08 | P0 | Cloud | CL16, AI04 |
| [CL24](CL.md#cl24) | Limity i ostrzeżenia | M6-08 | P1 | Cloud | CL23 |
| [CL25](CL.md#cl25) | SSO przedsiębiorstw | M6-08 | P1 | Cloud | CL06, CL04 |
| [CL26](CL.md#cl26) | Cykl życia pracownika | M6-08 | P1 | Cloud | CL25 |
| [CL27](CL.md#cl27) | Panel pomocy | M6-09 | P0 | Cloud | CL06, CL04 |
| [CL28](CL.md#cl28) | Audyt organizacji | M6-09 | P1 | Cloud | CL27 |
| [CL29](CL.md#cl29) | Monitoring i SLA | M6-09 | P0 | Cloud | CL13 |
| [CL30](CL.md#cl30) | Rozliczenia marketplace | M9-01 | P2 | Cloud | CL18, GO19, GO20 |
| [SE01](SE.md#se01) | Rejestr pochodzenia | M5-03 | P0 | Alfa | — |
| [SE02](SE.md#se02) | Źródła wdrożenia AGPL | M5-03 | P0 | Alfa | SE01 |
| [SE03](SE.md#se03) | Prawa do wkładów | M5-03 | P0 | Alfa | SE01 |
| [SE04](SE.md#se04) | Granica komercyjna | M5-03 | P0 | Cloud | SE03 |
| [SE05](SE.md#se05) | Marka i oficjalna dystrybucja | M5-05 | P1 | Alfa | — |
| [SE06](SE.md#se06) | Prywatność | M5-03 | P0 | Alfa | — |
| [SE07](SE.md#se07) | Raport awarii za zgodą | M5-03 | P0 | Alfa | SE06 |
| [SE08](SE.md#se08) | Eksport i usunięcie konta | M6-09 | P0 | Cloud | SE06, CL13 |
| [SE09](SE.md#se09) | Granice parserów | M5-03 | P0 | Alfa | RS07 |
| [SE10](SE.md#se10) | Izolacja podglądu | M5-03 | P0 | Alfa | — |
| [SE11](SE.md#se11) | Dostęp do usług | M5-03 | P0 | Alfa | AI08 |
| [SE12](SE.md#se12) | Sekrety wydania | M5-03 | P0 | Alfa | — |
| [SE13](SE.md#se13) | Łańcuch dostaw | M5-03 | P0 | Alfa | SE12 |
| [SE14](SE.md#se14) | Obsługa incydentu | M5-05 | P0 | Alfa | SE07 |
| [SE15](SE.md#se15) | Odwołanie rozszerzenia | M9-01 | P0 | Później | — |
| [GO01](GO.md#go01) | Protokół K11 | M1-12 | P0 | M1 | — |
| [GO02](GO.md#go02) | Lokalizacja interfejsu | M5-01 | P1 | Alfa | — |
| [GO03](GO.md#go03) | Regionalne formaty | M5-01 | P1 | Alfa | GO02 |
| [GO04](GO.md#go04) | Długi interfejs i RTL | M5-01 | P1 | Alfa | GO02 |
| [GO05](GO.md#go05) | Czytniki ekranu K10 | M5-04 | P0 | Alfa | — |
| [GO06](GO.md#go06) | Audyt stanów | M5-04 | P0 | Alfa | GO05 |
| [GO07](GO.md#go07) | Mapa dostępnych funkcji | M5-01 | P0 | Alfa | — |
| [GO08](GO.md#go08) | Pierwsze 15 minut | M5-05 | P1 | Alfa | GO07 |
| [GO09](GO.md#go09) | Materiały startowe | M5-05 | P1 | Alfa | GO08 |
| [GO10](GO.md#go10) | Pierwszy wkład | M5-05 | P1 | Alfa | SE03 |
| [GO11](GO.md#go11) | Obsługa zgłoszeń | M5-05 | P1 | Alfa | SE07 |
| [GO12](GO.md#go12) | Partnerzy K14 | M6-12 | P1 | Cloud | — |
| [GO13](GO.md#go13) | Porównanie przed premierą | M6-12 | P1 | Beta | AI18 |
| [GO14](GO.md#go14) | Odbiór 65 tras | M6-12 | P0 | Beta | GO07 |
| [GO15](GO.md#go15) | Kandydat do wydania | M5-05 | P0 | Alfa | SE02, SE13 |
| [GO16](GO.md#go16) | Strona produktu | M5-05 | P1 | Alfa | GO15 |
| [GO17](GO.md#go17) | Stopniowe udostępnienie | M5-05 | P0 | Alfa | GO15, SE14 |
| [GO18](GO.md#go18) | Powroty użytkowników | M6-12 | P1 | Cloud | GO12, SE06 |
| [GO19](GO.md#go19) | Publikacja społecznościowa | M9-01 | P1 | Później | SE15 |
| [GO20](GO.md#go20) | Moderacja i odwołania | M9-01 | P1 | Później | GO19 |
