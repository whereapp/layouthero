# GO · Dostępność, społeczność i premiera

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Produkt, QA i utrzymanie. Dokumentuj rzeczywiste próby, kryteria rekrutacji i rezygnacje. Bez zgody nie zbieraj danych ani nie publikuj materiałów.

## GO01

**Protokół K11** · [M1-12](../V4.md#m1-12) · P0 · M1

- **Wymaga** — warunków pakietu
- **Zakres** — Zamroź wersję, próbny dokument, neutralną instrukcję i zapis pomocy dla 12 uczestników.
- **Odbiór** — Policz pełną ścieżkę ≥10/12 oraz edycję i cofnięcie bez pomocy ≥9/12, medianę i przeszkody.
- **Próba negatywna** — Rezygnacje zachowaj w raporcie. Automaty i pilotaż nie zastępują osób.
- **Dowód** — Anonimowe wyniki lub jawny brak.

## GO02

**Lokalizacja interfejsu** · [M5-01](../V4.md#m5-01) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Wyodrębnij komunikaty, skróty, etykiety dostępności i błędy z komponentów.
- **Odbiór** — Przełącz próbne pl i en bez przeładowania. Nazwy warstw i dokument pozostają bez zmian.
- **Próba negatywna** — Brak klucza używa języka bazowego z ostrzeżeniem dla QA.
- **Dowód** — Raport braków.

## GO03

**Regionalne formaty** · [M5-01](../V4.md#m5-01) · P1 · Alfa

- **Wymaga** — [GO02](GO.md#go02)
- **Zakres** — Oddziel prezentację liczb, dat i liczb mnogich od zapisu kanonicznego.
- **Odbiór** — Wpisz 12,5 w pl i 12.5 w en. Ten sam wynik dokumentu, prawidłowe komunikaty 1/2/5.
- **Próba negatywna** — Niejednoznaczny zapis wymaga korekty bez utraty poprzedniej wartości.
- **Dowód** — Testy lokalizacji.

## GO04

**Długi interfejs i RTL** · [M5-01](../V4.md#m5-01) · P1 · Alfa

- **Wymaga** — [GO02](GO.md#go02)
- **Zakres** — Wydłuż napisy o 40%, odwróć kierunek nawigacji z wyjątkiem geometrii projektu.
- **Odbiór** — Na 320 i 768 px dotrzyj do akcji i nazw warstw bez zasłonięcia fokusu.
- **Próba negatywna** — Nie skracaj niewidocznie komunikatu o utracie danych.
- **Dowód** — Zrzuty PL i pseudo-RTL.

## GO05

**Czytniki ekranu K10** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Przejdź proces VoiceOver z Safari i NVDA z Firefox, uwzględnij opis wyboru oraz alternatywę dla canvasu.
- **Odbiór** — Utwórz, przesuń, cofnij i wyeksportuj bez myszy. Zapisz wypowiadane nazwy i kolejność.
- **Próba negatywna** — Niedostępne urządzenie to brak pomiaru, nie zaliczenie.
- **Dowód** — Protokoły obu platform.

## GO06

**Audyt stanów** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [GO05](GO.md#go05)
- **Zakres** — Uruchom skaner z podaną wersją, potem ręcznie zweryfikuj fokus, powiększenie, kontrast i redukcję ruchu.
- **Odbiór** — Dla każdej ścieżki wydania zero otwartych problemów krytycznych i wysokich według K10.
- **Próba negatywna** — Fałszywy alarm wymaga reprodukcji oraz uzasadnienia.
- **Dowód** — Raport per ekran.

## GO07

**Mapa dostępnych funkcji** · [M5-01](../V4.md#m5-01) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Przypisz każdej akcji stan wdrożona, eksperymentalna lub planowana oraz dowód.
- **Odbiór** — W Plan, Explore, Review i Deliver przejdź wszystkie aktywne przyciski i sprawdź wynik.
- **Próba negatywna** — Niewdrożone akcje nie mogą raportować sukcesu ani udawać aktywnej funkcji.
- **Dowód** — Inwentarz akcji.

## GO08

**Pierwsze 15 minut** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — [GO07](GO.md#go07)
- **Zakres** — Przygotuj jeden przykład od edycji przez responsive i audyt po lokalny eksport bez konta.
- **Odbiór** — Nowy tester kończy instrukcję na czystym profilu. Zapisz rzeczywisty czas i miejsca pomocy.
- **Próba negatywna** — Jeśli AI niedostępne, ścieżka ręczna prowadzi do wyniku.
- **Dowód** — Nagranie i czasy.

## GO09

**Materiały startowe** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — [GO08](GO.md#go08)
- **Zakres** — Napisz przewodnik, mapę skrótów, migracje i instrukcję ratowania pliku dla konkretnego wydania.
- **Odbiór** — Sprawdź wszystkie linki i odtwórz każdą instrukcję z opublikowanego kandydata.
- **Próba negatywna** — Nieaktualne funkcje oznacz wersją, usuń nieczynne odnośniki.
- **Dowód** — Test dokumentacji.

## GO10

**Pierwszy wkład** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — [SE03](SE.md#se03)
- **Zakres** — Przygotuj trzy niewielkie zgłoszenia z reprodukcją, ograniczeniami i wymaganym testem oraz opis procesu praw.
- **Odbiór** — Niezależna osoba na kopii lokalnej odtwarza problem i uruchamia właściwy test.
- **Próba negatywna** — Brak płatnego klucza nie blokuje zestawu lokalnego.
- **Dowód** — Raport z czystego środowiska.

## GO11

**Obsługa zgłoszeń** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — [SE07](SE.md#se07)
- **Zakres** — Rozdziel awarie, utratę pliku, sugestie i prywatne zgłoszenia bezpieczeństwa.
- **Odbiór** — Przypisz przykładowym zgłoszeniom właściciela, priorytet i wynik weryfikacji poprawki.
- **Próba negatywna** — Formularz ostrzega przed umieszczeniem prywatnego projektu.
- **Dowód** — Próbny przebieg triage.

## GO12

**Partnerzy K14** · [M6-12](../V4.md#m6-12) · P1 · Cloud

- **Wymaga** — warunków pakietu
- **Zakres** — Zaprojektuj cztery cotygodniowe próby dla pięciu partnerów za ich zgodą.
- **Odbiór** — Policz powroty i konkretne płatne zastosowania oddzielnie. Cele ≥3 powroty w cyklu oraz ≥3 wskazania zastosowania.
- **Próba negatywna** — Brak deklaracji nie jest chęcią zakupu. Nie ekstrapoluj przychodu.
- **Dowód** — Anonimowy raport K14.

## GO13

**Porównanie przed premierą** · [M6-12](../V4.md#m6-12) · P1 · Beta

- **Wymaga** — [AI18](AI.md#ai18)
- **Zakres** — Przypnij wersje minimum dwóch porównywalnych produktów, zestaw ślepy i limity K01–K06.
- **Odbiór** — Zestaw ocenę, wykonanie, czas i koszt z progami kontraktu dla identycznych prób.
- **Próba negatywna** — Nierówny dostęp do funkcji lub brak wyniku opisz przed publiczną tezą.
- **Dowód** — Tabela i protokół oceny.

## GO14

**Odbiór 65 tras** · [M6-12](../V4.md#m6-12) · P0 · Beta

- **Wymaga** — [GO07](GO.md#go07)
- **Zakres** — Dla każdej trasy podaj ścieżkę wejścia, zmianę danych, wyjście, dostępność i dowód rewizji.
- **Odbiór** — Porównaj z macierzą SCREENS oraz dodatkowymi powierzchniami. Każda deklarowana funkcja ma sprawdzalny efekt.
- **Próba negatywna** — Sam zrzut lub powiązanie w katalogu nie zalicza trasy.
- **Dowód** — Macierz odbioru.

## GO15

**Kandydat do wydania** · [M5-05](../V4.md#m5-05) · P0 · Alfa

- **Wymaga** — [SE02](SE.md#se02), [SE13](SE.md#se13)
- **Zakres** — Przypnij SHA, sumy, źródła, ograniczenia i instrukcję powrotu do ostatniego bezpiecznego wydania.
- **Odbiór** — Niezależny tester instaluje i otwiera próbny plik. Późniejsza zmiana kodu unieważnia odbiór binariów.
- **Próba negatywna** — Niezgodny hash blokuje dystrybucję.
- **Dowód** — Manifest RC.

## GO16

**Strona produktu** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — [GO15](GO.md#go15)
- **Zakres** — Pokaż prawdziwą sesję, obsługiwane systemy, warunki kodu i rozróżnienie pracy lokalnej oraz usług.
- **Odbiór** — Sprawdź pierwszy start, pobranie, źródła i zgłoszenie błędu na telefonie i desktopie.
- **Próba negatywna** — Brak gotowego instalatora prowadzi do uczciwego opisu stanu.
- **Dowód** — Test odnośników.

## GO17

**Stopniowe udostępnienie** · [M5-05](../V4.md#m5-05) · P0 · Alfa

- **Wymaga** — [GO15](GO.md#go15), [SE14](SE.md#se14)
- **Zakres** — Zdefiniuj próbę wewnętrzną, ograniczoną grupę i decyzję o rozszerzeniu z osobą odpowiedzialną.
- **Odbiór** — Przećwicz cofnięcie po regresji zapisu. Sprawdź zgodność plików z wersją ratunkową.
- **Próba negatywna** — Potwierdzona utrata danych zatrzymuje rozszerzenie. Publikacja po osobnej zgodzie.
- **Dowód** — Protokół decyzji.

## GO18

**Powroty użytkowników** · [M6-12](../V4.md#m6-12) · P1 · Cloud

- **Wymaga** — [GO12](GO.md#go12), [SE06](SE.md#se06)
- **Zakres** — Ustal dobrowolny pomiar pierwszej edycji, następnego otwarcia i eksportu po 1, 7 i 30 dniach.
- **Odbiór** — Na syntetycznej próbie policz unikalne osoby i mianowniki każdej kohorty.
- **Próba negatywna** — Odmowa pomiaru nie blokuje funkcji. Nieobserwowanych osób nie licz jako porzucenia.
- **Dowód** — Definicje i tabela.

## GO19

**Publikacja społecznościowa** · [M9-01](../V4.md#m9-01) · P1 · Później

- **Wymaga** — [SE15](SE.md#se15)
- **Zakres** — Dodaj kontrolę praw, prywatnych danych, źródła remiksu i wersji pliku przed udostępnieniem.
- **Odbiór** — Remiks zachowuje autorstwo i licencję, nie zawiera prywatnych komentarzy ani sekretów.
- **Próba negatywna** — Brak prawa do użytej grafiki zatrzymuje publikację zestawu.
- **Dowód** — Porównanie paczek.

## GO20

**Moderacja i odwołania** · [M9-01](../V4.md#m9-01) · P1 · Później

- **Wymaga** — [GO19](GO.md#go19)
- **Zakres** — Zdefiniuj kolejkę zgłoszeń, rozdział ról, wycofanie z indeksu i przegląd decyzji.
- **Odbiór** — Ukryj przykład, sprawdź wyszukiwarkę i link bezpośredni, następnie przywróć po odwołaniu.
- **Próba negatywna** — Zgłaszający pozostaje niewidoczny dla autora. Moderator własnego materiału wyłączony.
- **Dowód** — Rejestr przykładowej sprawy.
