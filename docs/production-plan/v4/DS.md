# DS · Design System i biblioteki

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Rdzeń i biblioteka UI. Użyj wspólnego przykładu z kartą, przyciskiem, ikoną i dwoma motywami. Sprawdź zachowanie ID po każdym imporcie.

## DS01

**Typy tokenów** · [M2-03](../V4.md#m2-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Oddziel wartości bazowe, semantyczne i komponentowe z jawnymi jednostkami.
- **Odbiór** — Zmień bazę odstępów, sprawdź propagację do dwóch poziomów.
- **Próba negatywna** — Odrzuć czas w miejscu długości, wskaż pełną ścieżkę.
- **Dowód** — Graf typów.

## DS02

**Dziedziczenie trybów** · [M2-03](../V4.md#m2-03) · P0 · Alfa

- **Wymaga** — [DS01](DS.md#ds01)
- **Zakres** — Ustal pierwszeństwo wartości lokalnej, trybu i jawnego fallbacku.
- **Odbiór** — Zmień wyłącznie ciemny tryb instancji. Pozostałe pozostają bez zmian.
- **Próba negatywna** — Brak wartości w całym łańcuchu zgłoś zamiast domyślnej czerni.
- **Dowód** — Tabela rozwiązań.

## DS03

**Wymiana tokenów** · [M2-03](../V4.md#m2-03) · P1 · Alfa

- **Wymaga** — [DS01](DS.md#ds01)
- **Zakres** — Zdefiniuj obsługiwany profil JSON, aliasy, grupy i mapowanie jednostek.
- **Odbiór** — Przenieś między dwoma projektami bibliotekę z aliasami i porównaj wartości.
- **Próba negatywna** — Nieznane rozszerzenia zachowaj lub przerwij z raportem strat.
- **Dowód** — Dwie paczki i diff.

## DS04

**Scalanie kolekcji** · [M2-03](../V4.md#m2-03) · P1 · Alfa

- **Wymaga** — [DS03](DS.md#ds03)
- **Zakres** — Rozróżnij zgodność po ID od identycznej nazwy i pokaż konflikty.
- **Odbiór** — Scal dwie kolekcje z nazwą primary i innymi wartościami przez zmianę nazwy.
- **Próba negatywna** — Anulowanie nie zmienia odwołań.
- **Dowód** — Mapa ID.

## DS05

**Właściwości komponentów** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Dodaj typ logiczny, tekstowy, wybór i wartości domyślne.
- **Odbiór** — Wyłącz ikonę i zmień podpis bez odłączenia od źródła.
- **Próba negatywna** — Niepoprawny typ nie nadpisuje poprawnej wartości.
- **Dowód** — Test schematu.

## DS06

**Sloty** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS05](DS.md#ds05)
- **Zakres** — Określ dozwolone typy dzieci, liczbę i treść zastępczą.
- **Odbiór** — Podmień zawartość karty na formularz, zresetuj do przykładu.
- **Próba negatywna** — Wstawienie własnego rodzica odrzucone przed zapisem.
- **Dowód** — Drzewo instancji.

## DS07

**Zagnieżdżone instancje** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS05](DS.md#ds05)
- **Zakres** — Adresuj nadpisania ścieżką stabilnych ID zamiast nazw.
- **Odbiór** — W dwóch kartach z przyciskiem o tej samej nazwie zmień tylko drugi.
- **Próba negatywna** — Po zmianie źródła pokaż osierocone nadpisanie.
- **Dowód** — Test duplikatów nazw.

## DS08

**Instance swap** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS07](DS.md#ds07)
- **Zakres** — Mapuj zgodne pola między komponentami i pokaż niedopasowane.
- **Odbiór** — Przełącz Button na Link, zachowaj podpis i wariant zgodny z typem.
- **Próba negatywna** — Nie przenoś niezgodnego stanu bez potwierdzenia.
- **Dowód** — Diff przed zatwierdzeniem.

## DS09

**Graf zależności** · [M2-04](../V4.md#m2-04) · P0 · Alfa

- **Wymaga** — [DS07](DS.md#ds07)
- **Zakres** — Wylicz zależności bezpośrednie i przechodnie, blokuj cykle.
- **Odbiór** — Zmiana ikony wskazuje przycisk, kartę oraz wszystkie używające ramki.
- **Próba negatywna** — Cykl przez slot wskazuje pełny łańcuch ID.
- **Dowód** — Raport wpływu.

## DS10

**Duplikaty biblioteki** · [M4-01](../V4.md#m4-01) · P1 · Alfa

- **Wymaga** — [DS09](DS.md#ds09)
- **Zakres** — Wyszukuj zgodne poddrzewa i oddziel podobieństwo wizualne od zgodności właściwości.
- **Odbiór** — Dwie identyczne karty trafiają do grupy, różny kontrakt oznacz ostrzeżeniem.
- **Próba negatywna** — Nie łącz automatycznie podobnych nazw.
- **Dowód** — Zestaw trafień.

## DS11

**Wersje biblioteki** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS09](DS.md#ds09)
- **Zakres** — Twórz niemodyfikowalne wydania z manifestem i zmianami kontraktów.
- **Odbiór** — Opublikuj lokalne v1 i v2. Projekt przypięty do v1 odtwarza v1.
- **Próba negatywna** — Druga treść pod identyczną wersją zostaje odrzucona.
- **Dowód** — Hashe wydań.

## DS12

**Wycofywanie komponentu** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS11](DS.md#ds11)
- **Zakres** — Dodaj komunikat, zamiennik, datę i listę użyć.
- **Odbiór** — Stary komponent działa w istniejącym pliku, nowy wybór sugeruje zamiennik.
- **Próba negatywna** — Brak zamiennika nie usuwa instancji.
- **Dowód** — Scenariusz aktualizacji.

## DS13

**Migracja instancji** · [M2-04](../V4.md#m2-04) · P1 · Alfa

- **Wymaga** — [DS12](DS.md#ds12), [DS08](DS.md#ds08)
- **Zakres** — Przygotuj mapę starych pól, próbę bez zapisu i zbiorcze zatwierdzenie.
- **Odbiór** — Przenieś 20 instancji. Zachowaj prawidłowe nadpisania oraz wynik undo.
- **Próba negatywna** — Nierozwiązany konflikt blokuje całą zatwierdzaną partię.
- **Dowód** — Raport 20 instancji.

## DS14

**Macierz komponentu** · [M2-06](../V4.md#m2-06) · P0 · Alfa

- **Wymaga** — [DS05](DS.md#ds05)
- **Zakres** — Zbuduj przykłady rozmiarów, trybów, stanów klawiatury i długich etykiet.
- **Odbiór** — Każda wspierana kombinacja ma obraz i wynik obsługi z klawiatury.
- **Próba negatywna** — Niedozwolona kombinacja wyjaśniona zamiast pustego przykładu.
- **Dowód** — Galeria stanów.

## DS15

**Spójność z kodem** · [M6-06](../V4.md#m6-06) · P1 · Beta

- **Wymaga** — [DS11](DS.md#ds11)
- **Zakres** — Porównaj kontrakt biblioteki z wersją komponentu używaną w repozytorium.
- **Odbiór** — Usuń testowy wariant w kodzie i wskaż wszystkie zagrożone instancje.
- **Próba negatywna** — Bez dostępu oznacz brak weryfikacji, zachowaj ostatnie mapowanie.
- **Dowód** — Raport rozbieżności.
