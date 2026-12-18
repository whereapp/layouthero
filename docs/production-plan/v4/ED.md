# ED · Edytor i narzędzia precyzyjne

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Frontend i grafika. Zacznij od tekstu i schowka. Zaawansowane efekty wymagają porównania renderera, inspektora oraz eksportu.

## ED01

**Schowek strukturalny** · [M1-09](../V4.md#m1-09) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Serializuj wybrany podgraf z kolejnością, transformacją i wersją formatu.
- **Odbiór** — Skopiuj grupę z trzema dziećmi. Wklejona ma nowe ID i identyczny układ.
- **Próba negatywna** — Przy odmowie systemowej udostępnij kopię wewnątrz sesji.
- **Dowód** — Porównanie drzew.

## ED02

**Wklejanie między plikami** · [M2-02](../V4.md#m2-02) · P1 · Alfa

- **Wymaga** — [ED01](ED.md#ed01)
- **Zakres** — Przenieś tylko użyte zasoby i przemapuj odwołania w projekcie docelowym.
- **Odbiór** — Dwie warstwy z jednym zdjęciem dodają jeden plik, źródło bez zmian.
- **Próba negatywna** — Kolizja nazw nie zastępuje obcego komponentu. Pokaż wybór.
- **Dowód** — Manifest A i B.

## ED03

**Schowek systemowy** · [M2-02](../V4.md#m2-02) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozróżnij tekst, bitmapę i SVG, korzystaj z walidatora importu.
- **Odbiór** — Wklej z zewnątrz PNG i SVG, porównaj wymiary oraz kolejność.
- **Próba negatywna** — Niedozwolony SVG nie tworzy warstwy ani żądania sieciowego.
- **Dowód** — E2E i log sieci.

## ED04

**Kopiowanie stylu** · [M2-03](../V4.md#m2-03) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Oddziel wygląd od pozycji, treści i ID. Zachowuj zgodne referencje tokenów.
- **Odbiór** — Przenieś styl tekstu na dwa inne napisy bez zmiany słów i położeń.
- **Próba negatywna** — Pomiń niezgodny typ z listą pominiętych pól.
- **Dowód** — Diff właściwości.

## ED05

**Wklej w miejscu** · [M1-09](../V4.md#m1-09) · P1 · Alfa

- **Wymaga** — [ED01](ED.md#ed01)
- **Zakres** — Przelicz współrzędne względem docelowej ramki niezależnie od zoomu.
- **Odbiór** — Przenieś punkt 12,24 między ramkami przy 25% i 200%. Lokalna pozycja identyczna.
- **Próba negatywna** — Przy zablokowanym celu poproś o wybór rodzica.
- **Dowód** — Test macierzy.

## ED06

**Inteligentne powielanie** · [M1-09](../V4.md#m1-09) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Zapamiętaj przesunięcie ostatniej kopii do zmiany zaznaczenia.
- **Odbiór** — Z X=10 utwórz kopię na 34, ponów dwa razy. Wyniki 58 i 82.
- **Próba negatywna** — Zmiana obiektu kasuje poprzedni wektor.
- **Dowód** — Sekwencja komend.

## ED07

**Seryjna zmiana nazw** · [M1-09](../V4.md#m1-09) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Pokaż podgląd wzorca, indeksu początkowego i dopełnienia zerami w kolejności drzewa.
- **Odbiór** — Nazwij trzy warstwy Card-08 do Card-10, cofnij jednym krokiem.
- **Próba negatywna** — Pusty wynik lub anulowanie zachowuje wszystkie stare nazwy.
- **Dowód** — Drzewo przed i po.

## ED08

**Znajdź i zamień** · [M1-09](../V4.md#m1-09) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Rozdziel zakres strony, wyboru i projektu. Pokaż liczbę zastąpień oraz blokad.
- **Odbiór** — Z czterech trafień jedno zablokowane. Zmień trzy i zachowaj formatowanie.
- **Próba negatywna** — Po zmianie rewizji przelicz trafienia przed zapisem.
- **Dowód** — Test tekstów Unicode.

## ED09

**Nieskończone płótno** · [M1-08](../V4.md#m1-08) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Oddziel przesunięcie kamery od geometrii dokumentu i obsłuż ujemne pozycje.
- **Odbiór** — Przesuń kamerę do odległej ramki i wróć. Porównaj trafienia oraz hash.
- **Próba negatywna** — Po osiągnięciu granicy dokładności ogranicz kamerę bez skoku obiektów.
- **Dowód** — Ślad kamery.

## ED10

**Minimapa** · [M1-08](../V4.md#m1-08) · P2 · Rozwój

- **Wymaga** — [ED09](ED.md#ed09)
- **Zakres** — Pokaż uproszczone ramki i prostokąt widoku, obsłuż klik i klawiaturę.
- **Odbiór** — Przejdź do skrajnej ramki i porównaj środek widoku z minimapą.
- **Próba negatywna** — Przy pustej stronie ukryj nawigację bez dzielenia przez zero.
- **Dowód** — Nagranie.

## ED11

**Głęboki wybór** · [M1-08](../V4.md#m1-08) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Dodaj wejście do grupy, wyjście do rodzica i listę obiektów pod kursorem.
- **Odbiór** — Wybierz dolny obiekt pod trzema nakładającymi się grupami i wróć Esc.
- **Próba negatywna** — Pomiń ukryte dzieci, oznacz zablokowane.
- **Dowód** — Test klawiatury.

## ED12

**Zaznaczanie kierunkowe** · [M1-08](../V4.md#m1-08) · P1 · Rozwój

- **Wymaga** — warunków pakietu
- **Zakres** — Rozróżnij pełne zawarcie od przecięcia, pokaż tryb ramki zaznaczenia.
- **Odbiór** — Przeciągnij przez połowę elementu w obu trybach. Tylko przecięcie dodaje element.
- **Próba negatywna** — Esc przywraca poprzedni zbiór ID.
- **Dowód** — Test obróconych warstw.

## ED13

**Przyciąganie do pikseli** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Przełącz wyrównanie krawędzi w przestrzeni projektu, zachowaj wartości ułamkowe przy wyłączeniu.
- **Odbiór** — Przesuń X=10,4 na najbliższą krawędź przy dwóch skalach. Ten sam wynik.
- **Próba negatywna** — Wyłączenie podczas ruchu usuwa korektę, undo wraca do 10,4.
- **Dowód** — Test współrzędnych.

## ED14

**Podgląd pikselowy** · [M6-10](../V4.md#m6-10) · P2 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Wyświetl raster docelowego eksportu 1× i 2× z siatką przy dużym zoomie.
- **Odbiór** — Porównaj fragment cienkiej linii z wyeksportowanym PNG przy 800%.
- **Próba negatywna** — Po zmianie skali unieważnij nieaktualny raster.
- **Dowód** — Dwa wycinki PNG.

## ED15

**Widok konturów** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — [ED11](ED.md#ed11)
- **Zakres** — Rysuj ścieżki bez wypełnień, zachowując możliwość trafienia w elementy.
- **Odbiór** — Wybierz zasłoniętą warstwę, wróć do pełnego widoku. Wybór pozostaje.
- **Próba negatywna** — Tryb nie odsłania warstw ukrytych i nie trafia do eksportu.
- **Dowód** — Porównanie eksportów.

## ED16

**Siatki układu** · [M2-01](../V4.md#m2-01) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Przechowuj kolumny, marginesy i odstępy per ramka poza treścią wydruku.
- **Odbiór** — Dla 1200 px, marginesów 60 i 12 kolumn z 11 przerwami po 12 otrzymaj 79 px na kolumnę.
- **Próba negatywna** — Ujemną szerokość zgłoś przed zapisaniem ustawień.
- **Dowód** — Test geometrii.

## ED17

**Siatka linii bazowych** · [M2-03](../V4.md#m2-03) · P1 · Alfa

- **Wymaga** — [ED16](ED.md#ed16)
- **Zakres** — Ustaw punkt początkowy, krok i powiązanie ze stylem tekstu.
- **Odbiór** — Przy początku 4 i kroku 8 pokaż prowadnice 4,12,20 po zmianie zoomu.
- **Próba negatywna** — Brak fontu oznacz jako pomiar zastępczy.
- **Dowód** — Zrzut z pomiarami.

## ED18

**Strony i sekcje** · [M1-09](../V4.md#m1-09) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Dodaj tworzenie, zmianę kolejności, nazwę oraz sekcje grupujące ramki.
- **Odbiór** — Zmień kolejność dwóch stron i otwórz plik. Aktywna strona wskazuje ten sam ID.
- **Próba negatywna** — Usunięcie ostatniej strony wymaga bezpiecznej pustej strony.
- **Dowód** — Test ponownego otwarcia.

## ED19

**Przenoszenie między dokumentami** · [M2-02](../V4.md#m2-02) · P1 · Alfa

- **Wymaga** — [ED18](ED.md#ed18), [ED02](ED.md#ed02)
- **Zakres** — Wykonaj kopiowanie, potwierdź trwały odczyt celu, potem usuń ze źródła.
- **Odbiór** — Przenieś sekcję ze zdjęciem i sprawdź oba dokumenty po restarcie.
- **Próba negatywna** — Niepełny zapis celu pozostawia oryginał. Ponowienie nie dubluje kopii.
- **Dowód** — Test przerwania.

## ED20

**Obszary eksportu** · [M4-02](../V4.md#m4-02) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Dodaj nazwany prostokąt przycięcia niezależny od drzewa treści.
- **Odbiór** — Wyeksportuj 120 × 80 przy 2×. Plik 240 × 160 zawiera tylko zaznaczony obszar.
- **Próba negatywna** — Zduplikowaną nazwę rozwiąż bez nadpisania pliku.
- **Dowód** — Pliki i manifest.

## ED21

**Gradient liniowy i radialny** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Edytuj uchwyty, pozycje i przezroczystość punktów koloru.
- **Odbiór** — Ustaw trzy punkty i przeskaluj ramkę. Porównaj próbki w centrum i na brzegu.
- **Próba negatywna** — Usunięcie poniżej dwóch punktów wymaga jawnego przejścia na kolor.
- **Dowód** — Próbki RGBA.

## ED22

**Gradient kątowy** · [M6-10](../V4.md#m6-10) · P2 · Beta

- **Wymaga** — [ED21](ED.md#ed21)
- **Zakres** — Zachowaj środek, obrót i zachowanie na granicy pełnego obrotu.
- **Odbiór** — Obróć o 360°, porównaj obraz i próbki po obu stronach szwu.
- **Próba negatywna** — Eksporter bez obsługi wskazuje obiekt i oferuje raster.
- **Dowód** — Obraz i ostrzeżenie.

## ED23

**Stos obrysów** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Osobno ustaw grubość, położenie, zakończenie, łączenie i kreskowanie.
- **Odbiór** — Porównaj wewnętrzny i zewnętrzny obrys 4 px po eksporcie oraz zmianie kolejności.
- **Próba negatywna** — Dla otwartej ścieżki wyłącz niewykonalne wyrównanie z opisem.
- **Dowód** — Wzorzec SVG.

## ED24

**Wiele wypełnień** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Niezależnie reguluj krycie, widoczność i kolejność farb na jednej warstwie.
- **Odbiór** — Zamień półprzezroczysty kolor i obraz miejscami, sprawdź wynik po restarcie.
- **Próba negatywna** — Uszkodzony obraz zachowuje pozostałe farby i odwołanie do naprawy.
- **Dowód** — Zapis i raster.

## ED25

**Cień wewnętrzny i zewnętrzny** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Rozdziel rozmycie, rozrost, kolor i przesunięcie od geometrii układu.
- **Odbiór** — Ustaw dwa cienie. Eksport mieści zewnętrzny, wewnętrzny pozostaje w masce.
- **Próba negatywna** — Wyłączenie cienia nie zmienia wymiarów Auto Layout.
- **Dowód** — Porównanie granic.

## ED26

**Rozmycie tła** · [M6-10](../V4.md#m6-10) · P2 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Rozdziel próbkowanie tła i rozmycie samego obiektu. Ogranicz do maski.
- **Odbiór** — Przesuń szkło nad szachownicą. Zmienia się tylko obszar pod szkłem.
- **Próba negatywna** — Po przekroczeniu budżetu jawnie obniż jakość podglądu, nie eksportu.
- **Dowód** — Wideo i pomiar pamięci.

## ED27

**Tryby mieszania** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — [ED24](ED.md#ed24)
- **Zakres** — Zdefiniuj kolejność kompozycji i izolację grup dla Multiply i Screen.
- **Odbiór** — Porównaj wynik mieszania dwóch szarych próbek ze wzorem w zadanej przestrzeni barw.
- **Próba negatywna** — Nieznany tryb zgłoś i zachowaj w danych do odtworzenia.
- **Dowód** — Test kanałów.

## ED28

**Maski alfa i wektorowe** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Ustal zasięg maski w grupie, edycję zawartości i zwolnienie maski.
- **Odbiór** — Przesuń obraz pod nieruchomym kołem. Zwolnienie ujawnia cały oryginał.
- **Próba negatywna** — Odrzuć maskę zawierającą własnego przodka.
- **Dowód** — Test drzewa i obrazu.

## ED29

**Operacje logiczne bez spłaszczenia** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Zachowuj argumenty i kolejność dla sumy, różnicy, przecięcia i XOR.
- **Odbiór** — Dwa kwadraty o polu 100 z częścią wspólną 50 dają pola 150,50,50,100.
- **Próba negatywna** — Puste przecięcie zachowuje edytowalne argumenty.
- **Dowód** — Pola i odtworzenie.

## ED30

**Sieci wektorowe** · [M6-10](../V4.md#m6-10) · P2 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Modeluj wspólny węzeł, rozgałęzienia i wypełniane regiony.
- **Odbiór** — Przesuń punkt współdzielony przez trzy krawędzie. Wszystkie pozostają połączone.
- **Próba negatywna** — Usunięcie odcinka otwiera region bez usuwania sąsiedniego.
- **Dowód** — Test topologii.

## ED31

**Operacje na krzywych** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Wstaw punkt w parametrze t, rozcinaj i łącz końce ścieżek.
- **Odbiór** — Podziel krzywą w połowie, porównaj 101 próbek z oryginałem w tolerancji silnika.
- **Próba negatywna** — Nie łącz końców z różnych zablokowanych grup.
- **Dowód** — Odchylenie próbek.

## ED32

**Korekcja zdjęć** · [M6-10](../V4.md#m6-10) · P2 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Zapisz ekspozycję, nasycenie i kontrast jako parametry instancji.
- **Odbiór** — Zmodyfikuj jedną z dwóch kopii. Reset przywraca obraz bez zmiany źródłowego hashu.
- **Próba negatywna** — Przerwane dekodowanie zachowuje ustawienia i ostatni poprawny obraz.
- **Dowód** — Hash i próbki barw.

## ED33

**Niezależne narożniki** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — warunków pakietu
- **Zakres** — Edytuj cztery promienie, blokadę proporcji i wygładzenie.
- **Odbiór** — Na ramce 100 × 40 wymuś zbyt duże promienie. Ogranicz wynik bez przecięcia łuków.
- **Próba negatywna** — Po powiększeniu wróć do wartości zadanych, nie obciętych.
- **Dowód** — Test ścieżki.

## ED34

**Edycja IME i zaznaczeń** · [M1-09](../V4.md#m1-09) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Traktuj kompozycję tekstu jako pojedynczą operację. Nie przechwytuj skrótów w trakcie.
- **Odbiór** — Wprowadź tekst japoński, polskie znaki i emoji rodzinne. Backspace usuwa cały grafem.
- **Próba negatywna** — Anulowanie kompozycji nie uruchamia narzędzia ani zapisu.
- **Dowód** — Test na rzeczywistej klawiaturze.

## ED35

**Skład wielojęzyczny** · [M6-10](../V4.md#m6-10) · P1 · Beta

- **Wymaga** — [ED34](ED.md#ed34)
- **Zakres** — Obsłuż kierunek akapitu, ligatury, wybór fontu zastępczego i ruch kursora.
- **Odbiór** — Połącz arabski, liczby i łacinę. Porównaj kolejność logiczną po skopiowaniu oraz wygląd CLI i UI.
- **Próba negatywna** — Brak glifu wskaż z zakresem znaków bez zmiany oryginału.
- **Dowód** — Próbnik tekstu i obrazy.
