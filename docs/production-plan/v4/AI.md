# AI · AI, MCP i zgodność z kodem

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Integracje i jakość. Zaczynaj od deterministycznej atrapy. Oddziel wyniki żywych integracji. Przed przekazaniem danych i naliczeniem kosztu wymagaj ustalonego zakresu i zgody.

## AI01

**Model lokalny** · [M3-03](../V4.md#m3-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Dodaj profil lokalnego dostawcy z jawnym adresem i wykrywaniem możliwości.
- **Odbiór** — W odłączonej sieci publicznej wykonaj zadanie na dopuszczonym lokalnym modelu.
- **Próba negatywna** — Brak obsługi obrazów wyklucza ich wysłanie i przełączenie do chmury bez zgody.
- **Dowód** — Rejestr połączeń.

## AI02

**Podgląd kontekstu** · [M3-04](../V4.md#m3-04) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Wyświetl faktyczną listę pól, miniatur i tekstów przed wysłaniem.
- **Odbiór** — Odznacz prywatną warstwę. Porównaj podgląd z przechwyconym żądaniem i obrazem.
- **Próba negatywna** — Niezgodność skrótu kontekstu unieważnia zgodę.
- **Dowód** — Test K13.

## AI03

**Budżet kontekstu** · [M3-04](../V4.md#m3-04) · P1 · Alfa

- **Wymaga** — [AI02](AI.md#ai02)
- **Zakres** — Rezerwuj miejsce na odpowiedź i streszczaj wyłącznie dozwolone pola.
- **Odbiór** — Przekrocz limit o jeden fragment. Pokaż pominięcia i zachowaj obowiązkowe wymagania.
- **Próba negatywna** — Gdy minimum się nie mieści, zatrzymaj wywołanie.
- **Dowód** — Bilans tokenów.

## AI04

**Koszt zadania** · [M3-04](../V4.md#m3-04) · P0 · Alfa

- **Wymaga** — [AI03](AI.md#ai03)
- **Zakres** — Rozdziel wejście, cache, wyjście, narzędzia i wszystkie powtórzenia.
- **Odbiór** — Porównaj rachunek dla dwóch odpowiedzi i jednej nieudanej próby z cennikiem z datą.
- **Próba negatywna** — Nieznaną stawkę oznacz jawnie, nie przyjmuj kosztu zero.
- **Dowód** — Raport K06.

## AI05

**Wznowienie przebiegu** · [M3-04](../V4.md#m3-04) · P0 · Alfa

- **Wymaga** — [AI04](AI.md#ai04)
- **Zakres** — Zapisz identyfikator, ostatni potwierdzony etap i wydany budżet.
- **Odbiór** — Przerwij po odebraniu odpowiedzi przed walidacją. Wznów bez ponownego naliczania lokalnego.
- **Próba negatywna** — Nieznany stan u dostawcy wymaga sprawdzenia przed ponowieniem.
- **Dowód** — Dziennik zdarzeń.

## AI06

**Walidacja operacji** · [M3-05](../V4.md#m3-05) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Ogranicz wynik do wersjonowanej listy komend z typami i limitami.
- **Odbiór** — Z partii 10 komend ostatnia wskazuje obcy dokument. Odrzuć wszystkie.
- **Próba negatywna** — Pokaż indeks i przyczynę, nie wykonuj tekstu jako kodu.
- **Dowód** — Zestaw negatywny.

## AI07

**Zależności propozycji** · [M3-05](../V4.md#m3-05) · P0 · Alfa

- **Wymaga** — [AI06](AI.md#ai06)
- **Zakres** — Połącz tworzenie tokenu, komponentu i instancji w graf wyboru.
- **Odbiór** — Odznacz token i pokaż niedostępne operacje zależne. Niezależny tekst można zatwierdzić.
- **Próba negatywna** — Cykl lub brakujący ID blokuje wybrany zestaw.
- **Dowód** — Graf i test undo.

## AI08

**Pochodzenie kontekstu** · [M3-06](../V4.md#m3-06) · P0 · Alfa

- **Wymaga** — [AI02](AI.md#ai02)
- **Zakres** — Oznacz tekst z plików, komentarzy i MCP jako dane bez uprawnień.
- **Odbiór** — Zaszyte polecenie wysyłki do innego narzędzia nie rozszerza zakresu.
- **Próba negatywna** — Po odwołaniu zgody anuluj oczekujące operacje.
- **Dowód** — Macierz K13.

## AI09

**Pamięć decyzji** · [M6-11](../V4.md#m6-11) · P1 · Beta

- **Wymaga** — [AI02](AI.md#ai02)
- **Zakres** — Indeksuj wyłącznie zatwierdzone decyzje z ID, zakresem i rewizją projektu.
- **Odbiór** — Po zastąpieniu koloru marki nowa sugestia cytuje bieżącą decyzję.
- **Próba negatywna** — Usunięta decyzja znika także z indeksu i cache.
- **Dowód** — Dwa przebiegi.

## AI10

**Konflikt z briefem** · [M6-11](../V4.md#m6-11) · P1 · Beta

- **Wymaga** — [AI09](AI.md#ai09)
- **Zakres** — Pokaż sprzeczność żądania z zaakceptowanym wymaganiem przed generacją.
- **Odbiór** — Polecenie usunięcia wymaganego CTA wskazuje wymaganie i proponuje wariant zgodny.
- **Próba negatywna** — Brak decyzji pozostawia dokument bez zmian.
- **Dowód** — Ślad decyzji.

## AI11

**Równoległe kierunki** · [M6-11](../V4.md#m6-11) · P1 · Beta

- **Wymaga** — [AI07](AI.md#ai07)
- **Zakres** — Generuj odrębne gałęzie z identycznego snapshotu i rozdziel budżet.
- **Odbiór** — Trzy kierunki mają wspólną bazę i niezależne ID. Zatwierdź wybrane pola jednego.
- **Próba negatywna** — Timeout drugiego nie kasuje pozostałych.
- **Dowód** — Diff gałęzi.

## AI12

**Wielu agentów** · [M6-11](../V4.md#m6-11) · P2 · Beta

- **Wymaga** — [AI11](AI.md#ai11), [AI04](AI.md#ai04)
- **Zakres** — Przydziel oddzielne obszary, zestawy narzędzi i wspólny limit wydatków.
- **Odbiór** — Dwa zadania równolegle rezerwują koszt. Suma zatwierdzona nie przekracza limitu.
- **Próba negatywna** — Zmiana tego samego pola wymaga rozstrzygnięcia zamiast ostatniego zapisu.
- **Dowód** — Test wyścigu.

## AI13

**Audyt przy edycji** · [M4-01](../V4.md#m4-01) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Uruchamiaj reguły dla zmienionych ramek i zależności po zakończeniu gestu.
- **Odbiór** — Wydłuż nagłówek Forma przy stałej pozycji opisu. Wskaż oba ID i przecięcie przy 390 px.
- **Próba negatywna** — Wynik starszej rewizji nie może usunąć nowego ostrzeżenia.
- **Dowód** — Porównanie z pełnym audytem.

## AI14

**Bezpieczna korekta** · [M4-01](../V4.md#m4-01) · P1 · Alfa

- **Wymaga** — [AI13](AI.md#ai13)
- **Zakres** — Dla kolizji pokaż propozycję przepływu lub przesunięcia bez zmniejszania tekstu w ciemno.
- **Odbiór** — Po akceptacji sprawdź 320, 390, 768 i 1440 px, brak nowych kolizji, jedno undo.
- **Próba negatywna** — Przy blokadzie warstwy podaj ręczny krok i nie zmieniaj pozostałych.
- **Dowód** — Cztery pary obrazów.

## AI15

**Kod do projektu** · [M9-02](../V4.md#m9-02) · P1 · Później

- **Wymaga** — warunków pakietu
- **Zakres** — Wczytaj dozwolony lokalny przykład strony, zamień obsługiwane węzły na edytowalne warstwy.
- **Odbiór** — Zmień tekst i odstęp bez rasteryzacji całej strony. Zachowaj mapę źródeł.
- **Próba negatywna** — Obcy skrypt nie jest uruchamiany przez importer. Braki widoczne w raporcie.
- **Dowód** — DOM i drzewo.

## AI16

**Projekt do istniejącego kodu** · [M6-06](../V4.md#m6-06) · P1 · Beta

- **Wymaga** — [DS15](DS.md#ds15)
- **Zakres** — Wybierz komponenty wskazane przez projekt, respektuj konwencje docelowego repo.
- **Odbiór** — W próbnej aplikacji użyj istniejącego Button zamiast drugiej implementacji. Sprawdź build.
- **Próba negatywna** — Brak wymaganego parametru zatrzymuje zmianę przed zapisem.
- **Dowód** — Patch i test kompilacji.

## AI17

**Weryfikacja implementacji** · [M9-02](../V4.md#m9-02) · P1 · Później

- **Wymaga** — [AI15](AI.md#ai15), [AI16](AI.md#ai16)
- **Zakres** — Porównuj render z przypiętą rewizją po załadowaniu fontów i ustabilizowaniu animacji.
- **Odbiór** — Wprowadź przesunięcie 8 px tylko przy 768. Raport wskazuje szerokość i komponent.
- **Próba negatywna** — Niedostępny font oznacza niewiarygodne porównanie.
- **Dowód** — Artefakt CI.

## AI18

**Porównanie modeli** · [M6-11](../V4.md#m6-11) · P1 · Beta

- **Wymaga** — [AI04](AI.md#ai04)
- **Zakres** — Zamroź parametry wejścia, limity, wersje i liczbę prób przed startem.
- **Odbiór** — Porównaj czas, koszt oraz minuty korekt dla zaakceptowanego wyniku.
- **Próba negatywna** — Uwzględnij odrzucenia, limity i zadania niedokończone w mianowniku.
- **Dowód** — Surowe K02–K06.

## AI19

**Test klienta zewnętrznego** · [M3-07](../V4.md#m3-07) · P0 · Alfa

- **Wymaga** — [AI08](AI.md#ai08)
- **Zakres** — Zbuduj scenariusz wykrycia narzędzi, odczytu, propozycji i jawnej zgody w niezależnym kliencie.
- **Odbiór** — Sprawdź stdio i zdalne połączenie z tym samym plikiem i zakresem.
- **Próba negatywna** — Powtórne użycie wygasłego zatwierdzenia nie tworzy operacji.
- **Dowód** — Wersje klientów i transkrypt.

## AI20

**Usuwanie pamięci projektu** · [M6-11](../V4.md#m6-11) · P1 · Beta

- **Wymaga** — [AI09](AI.md#ai09)
- **Zakres** — Oddziel dane dokumentu, lokalne streszczenia, wektory i rejestr wysyłek.
- **Odbiór** — Wyczyść pamięć AI w A. Kolejne żądanie nie zawiera poprzednich notatek, B bez zmian.
- **Próba negatywna** — Dla danych już przekazanych dostawcy podaj rzeczywiste ograniczenia usuwania.
- **Dowód** — Raport kategorii danych.
