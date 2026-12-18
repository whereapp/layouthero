# RS · Zapis, odzyskiwanie i zgodność plików

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Model dokumentu i pamięć trwała. Wykonuj awarie na kopiach. Rozróżniaj ratunkowy JSON, wersjonowane archiwum i dziennik edycji.

## RS01

**Granica autosave** · [M1-06](../V4.md#m1-06) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozróżnij zmianę w pamięci, kolejkę, trwały zapis i błąd. Proponowane opóźnienie 500 ms po bezczynności i maksymalnie 5 s ciągłej edycji do próby zapisu.
- **Odbiór** — Zegar testowy wymusza oba terminy. Potwierdzenie dopiero po zakończeniu transakcji.
- **Próba negatywna** — Stary wynik nie oznacza nowszej rewizji jako zapisanej.
- **Dowód** — Ślad zegara i rewizji.

## RS02

**Dziennik operacji** · [M1-06](../V4.md#m1-06) · P0 · Alfa

- **Wymaga** — [RS01](RS.md#rs01)
- **Zakres** — Powiąż rewizję bazową, kolejność i sumę kontrolną z każdą zatwierdzoną partią.
- **Odbiór** — Odtwórz 100 zmian ze snapshotu i dziennika. Porównaj stan kanoniczny.
- **Próba negatywna** — Uszkodzony ogon odizoluj, zaoferuj ostatni spójny stan.
- **Dowód** — Test odtwarzania.

## RS03

**Cofanie po restarcie** · [M1-10](../V4.md#m1-10) · P0 · Alfa

- **Wymaga** — [RS02](RS.md#rs02)
- **Zakres** — Zapisz odwracalne partie i kursor historii razem z dokumentem. Oddziel historię trwałą od sesyjnej.
- **Odbiór** — Zapisz A → B, zamknij, otwórz B, cofnij do treści A i ponów B.
- **Próba negatywna** — Dla starego pliku bez historii jawnie pokaż granicę cofania.
- **Dowód** — E2E z restartem procesu.

## RS04

**Rozgałęzienie historii** · [M1-10](../V4.md#m1-10) · P1 · Alfa

- **Wymaga** — [RS03](RS.md#rs03)
- **Zakres** — Zachowaj nazwane punkty i regułę przerwania redo po nowej edycji.
- **Odbiór** — Po A → B → undo → C ponowienie B wyłączone, nazwany punkt B dostępny jako kopia.
- **Próba negatywna** — Nie odtwórz komend obcej gałęzi na C.
- **Dowód** — Graf rewizji.

## RS05

**Kompakcja historii** · [M1-06](../V4.md#m1-06) · P1 · Alfa

- **Wymaga** — [RS02](RS.md#rs02)
- **Zakres** — Ustal limit miejsca, zachowaj przypięte punkty i potrzebne im zasoby.
- **Odbiór** — Po przekroczeniu limitu otwórz najstarszy zachowany punkt bez utraty obrazów.
- **Próba negatywna** — Przerwanie kompakcji zachowuje poprzedni indeks.
- **Dowód** — Test retencji.

## RS06

**Stara karta** · [M1-06](../V4.md#m1-06) · P0 · Alfa

- **Wymaga** — [RS02](RS.md#rs02)
- **Zakres** — Porównaj bazę przy każdym zapisie i pokaż różnice z wersją aktywną.
- **Odbiór** — Dwie karty zapisują tę samą rewizję. Druga może pobrać własną kopię.
- **Próba negatywna** — Utrata blokady po uśpieniu nie pozwala wymusić nadpisania.
- **Dowód** — E2E dwóch kart.

## RS07

**Pełne .lhproj** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Zdefiniuj manifest, wersję, dokument, tokeny, zależności i zasoby po skrócie. Oddziel od ratunkowego JSON.
- **Odbiór** — Wyeksportuj, wyczyść dane i zaimportuj. Zgodne treści, referencje oraz hashe.
- **Próba negatywna** — Niekompletną paczkę odrzuć przed utworzeniem wpisu projektu.
- **Dowód** — Archiwum i diff.

## RS08

**Migracje formatu** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — [RS07](RS.md#rs07)
- **Zakres** — Dodaj kolejne migratory i zestaw plików każdej obsługiwanej wersji. Pracuj na kopii.
- **Odbiór** — Najstarszy przykład przechodzi do bieżącej wersji. Drugi import nie zmienia treści.
- **Próba negatywna** — Przerwanie na każdym kroku zachowuje bajty oryginału.
- **Dowód** — Macierz migracji.

## RS09

**Nowszy format** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — [RS07](RS.md#rs07)
- **Zakres** — Sprawdź wersję i wymagane funkcje przed deserializacją.
- **Odbiór** — Nowszy nieobsługiwany plik oferuje zachowanie oryginału i komunikat o aktualizacji.
- **Próba negatywna** — Zablokuj zapis stratny i automatyczną migrację w dół.
- **Dowód** — Test przyszłej wersji.

## RS10

**Atomowy import** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — [RS07](RS.md#rs07)
- **Zakres** — Sprawdź pliki w magazynie tymczasowym i dopiero potem nadaj docelowe ID.
- **Odbiór** — Dwukrotny import tej samej paczki nie miesza projektów i nie gubi zdjęć.
- **Próba negatywna** — Błąd po ostatnim zasobie usuwa dane tymczasowe, katalog bez zmian.
- **Dowód** — Zrzut IndexedDB.

## RS11

**Współdzielone zasoby** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — [RS10](RS.md#rs10)
- **Zakres** — Śledź użycia między projektami, koszem i zachowanymi rewizjami.
- **Odbiór** — Usuń pierwszy z dwóch plików współdzielących obraz. Drugi oraz kosz dają się odtworzyć.
- **Próba negatywna** — Przerwany przegląd referencji niczego nie usuwa.
- **Dowód** — Test liczników.

## RS12

**Brak miejsca** · [M1-06](../V4.md#m1-06) · P0 · Alfa

- **Wymaga** — [RS01](RS.md#rs01)
- **Zakres** — Pokaż zużycie, ostatnią trwałą rewizję, pobranie kopii i ponowienie.
- **Odbiór** — Wymuś przekroczenie limitu, zwolnij miejsce, zapisz bez powtórzenia polecenia.
- **Próba negatywna** — Odmowa pobrania nie czyści zmian w pamięci.
- **Dowód** — Scenariusz quota.

## RS13

**Testy awarii K08** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [RS03](RS.md#rs03), [RS10](RS.md#rs10)
- **Zakres** — Wstrzyknij awarie przy zapisie dziennika, indeksu, zasobu i migracji.
- **Odbiór** — Wykonaj 100 rund tam, gdzie wspierane. Zero strat poza jawną granicą trwałości.
- **Próba negatywna** — Zapisz seed, ostatnią potwierdzoną rewizję i reprodukcję każdej porażki.
- **Dowód** — Raport stu prób.

## RS14

**Pełna sesja offline** · [M5-01](../V4.md#m5-01) · P0 · Alfa

- **Wymaga** — [RS07](RS.md#rs07)
- **Zakres** — Zachowaj powłokę, WASM, fonty i pliki lokalne po pierwszym poprawnym uruchomieniu.
- **Odbiór** — Odłącz sieć, uruchom ponownie, utwórz, edytuj i wyeksportuj projekt.
- **Próba negatywna** — Pierwsze uruchomienie bez cache wyjaśnia wymagania zamiast pustego ekranu.
- **Dowód** — Nagranie i rejestr żądań.

## RS15

**Aktualizacja cache** · [M5-01](../V4.md#m5-01) · P0 · Alfa

- **Wymaga** — [RS14](RS.md#rs14)
- **Zakres** — Wersjonuj zestaw JS, WASM i zasobów jako całość. Odłóż restart do zapisu.
- **Odbiór** — Przejdź z A do B przy dwóch otwartych kartach. Żadna nie miesza wersji.
- **Próba negatywna** — Niepełna aktualizacja pozostawia uruchamialną A.
- **Dowód** — Test dwóch wersji.

## RS16

**Awaria widoku** · [M5-01](../V4.md#m5-01) · P0 · Alfa

- **Wymaga** — [RS12](RS.md#rs12)
- **Zakres** — Izoluj błędy panelu, renderera i całej powłoki. Udostępnij ratunek poza uszkodzonym panelem.
- **Odbiór** — Wymuś wyjątek inspektora i pobierz najnowszą poprawną kopię.
- **Próba negatywna** — Druga awaria otwiera tryb bez rozszerzeń bez pętli restartów.
- **Dowód** — Test wyjątków.

## RS17

**Zgodność magazynu** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [RS14](RS.md#rs14)
- **Zakres** — Porównaj Chromium, Firefox i WebKit w profilu zwykłym oraz z ograniczonym zapisem.
- **Odbiór** — Po ponownym uruchomieniu otwórz projekt lub uprzedź o braku trwałości przed edycją.
- **Próba negatywna** — Odmowa IndexedDB umożliwia świadomy tryb tymczasowy.
- **Dowód** — Macierz przeglądarek.

## RS18

**Bezpieczny zapis desktopowy** · [M7-02](../V4.md#m7-02) · P0 · Później

- **Wymaga** — [RS08](RS.md#rs08)
- **Zakres** — Zapisz plik tymczasowy obok celu, sprawdź integralność i atomowo zastąp oryginał.
- **Odbiór** — Odłącz dysk w trakcie zapisu. Po powrocie dostępna kompletna wersja A lub B.
- **Próba negatywna** — Zewnętrzna zmiana pliku wymaga wyboru kopii.
- **Dowód** — Test systemów plików.

## RS19

**Kanały aktualizacji** · [M7-02](../V4.md#m7-02) · P0 · Później

- **Wymaga** — [RS18](RS.md#rs18)
- **Zakres** — Oddziel stable i beta, przypnij podpisy i minimalną wersję danych.
- **Odbiór** — Sprawdź przejście beta → stable z kopią projektu i zachowaniem preferencji.
- **Próba negatywna** — Starszy klient nie otwiera nowego formatu do zapisu.
- **Dowód** — Macierz wersji.

## RS20

**Przerwanie mobilne** · [M8-02](../V4.md#m8-02) · P0 · Później

- **Wymaga** — [RS03](RS.md#rs03)
- **Zakres** — Obsłuż tło, obrót, rozładowanie i wznowienie bez zależności od zdarzenia zamknięcia.
- **Odbiór** — Po uśpieniu przywróć trwałą rewizję i aktywną stronę.
- **Próba negatywna** — Niekompletny gest rysika nie tworzy drugiej ścieżki.
- **Dowód** — Test telefonu i tabletu.
