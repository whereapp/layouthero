# CL · Cloud, organizacje i rozliczenia

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Backend i operacje. Opcjonalny program komercyjny. Najpierw decyzje i testy na symulatorach. Żaden wpis nie upoważnia do zakupu usług, naliczania opłat ani publikacji. Funkcje lokalne pozostają niezależne.

## CL01

**Granice usług** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — warunków pakietu
- **Zakres** — Zaprojektuj podział lokalnego edytora, synchronizacji, tożsamości i rozliczeń. Ustal właściciela danych.
- **Odbiór** — Przy wyłączonej chmurze otwórz, edytuj i wyeksportuj lokalnie bez konta.
- **Próba negatywna** — Brak decyzji kosztowej pozostawia wyłącznie symulator.
- **Dowód** — ADR i diagram danych.

## CL02

**Konta** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL01](CL.md#cl01)
- **Zakres** — Obsłuż rejestrację, weryfikację adresu i logowanie do opcjonalnej chmury.
- **Odbiór** — Link potwierdza jedno konto raz, ponowienie logowania zachowuje lokalny projekt.
- **Próba negatywna** — Błędny adres lub wygasły link nie ujawnia istnienia konta.
- **Dowód** — Test tożsamości.

## CL03

**Odzyskanie konta** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL02](CL.md#cl02)
- **Zakres** — Wprowadź jednorazowe odzyskanie i unieważnienie innych sesji na żądanie.
- **Odbiór** — Po resecie stara sesja traci zapis, poprawna sesja otwiera własne projekty.
- **Próba negatywna** — Zużyty token odrzucony bez zmiany hasła.
- **Dowód** — Macierz sesji.

## CL04

**MFA** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL03](CL.md#cl03)
- **Zakres** — Dodaj drugi czynnik i jednorazowe kody awaryjne. Wymagaj ponownego potwierdzenia przy zmianie.
- **Odbiór** — Zaloguj się kodem zapasowym i wygeneruj nową pulę.
- **Próba negatywna** — Stare i wykorzystane kody nie działają.
- **Dowód** — Test wymiany.

## CL05

**Urządzenia** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL02](CL.md#cl02)
- **Zakres** — Pokaż sesje, ostatni dostęp i odwołanie wybranego urządzenia.
- **Odbiór** — Wyloguj telefon z desktopu, sprawdź odwołanie odświeżenia i kanału zmian.
- **Próba negatywna** — Nieudana rotacja zatrzymuje sesję bez usunięcia lokalnych szkiców.
- **Dowód** — Dziennik sesji.

## CL06

**Organizacje** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL02](CL.md#cl02)
- **Zakres** — Modeluj członkostwo i zasoby przez ID organizacji we wszystkich operacjach.
- **Odbiór** — Jedna osoba należy do dwóch zespołów. Wyszukiwanie i miniatury respektują aktywny zespół.
- **Próba negatywna** — Obcy ID nie pozwala pobrać danych ani metadanych.
- **Dowód** — Test izolacji.

## CL07

**Własność zespołu** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL06](CL.md#cl06)
- **Zakres** — Obsłuż przekazanie roli po potwierdzeniu odbiorcy i wycofanie zaproszenia.
- **Odbiór** — Po zmianie pozostaje właściciel z dostępem do faktur i danych.
- **Próba negatywna** — Zablokuj usunięcie ostatniego właściciela oraz wygasłe zaproszenie.
- **Dowód** — Macierz ról.

## CL08

**Region i lokalizacja** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL06](CL.md#cl06)
- **Zakres** — Udokumentuj miejsce przechowywania dokumentów, kopii, logów i żądań AI.
- **Odbiór** — Polityka organizacji ogranicza wszystkie wskazane magazyny do zatwierdzonej konfiguracji.
- **Próba negatywna** — Niedostępny region nie uruchamia cichego transferu w inne miejsce.
- **Dowód** — Mapa przepływów.

## CL09

**Pierwsza synchronizacja** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL08](CL.md#cl08), [RS07](RS.md#rs07)
- **Zakres** — Użytkownik wybiera plik i zespół, widzi zakres wysyłki oraz rozmiar.
- **Odbiór** — Jedno zatwierdzenie przenosi tylko wybrany dokument z zasobami.
- **Próba negatywna** — Przerwanie przed potwierdzeniem nie tworzy widocznej półkopii.
- **Dowód** — Manifest i transfer.

## CL10

**Kolejka offline** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL09](CL.md#cl09)
- **Zakres** — Przechowuj lokalne operacje z ID, bazą i potwierdzeniem serwera.
- **Odbiór** — Przerwij po wysłaniu, przed potwierdzeniem. Wznowienie daje jedną rewizję.
- **Próba negatywna** — Odwołanie roli blokuje wysyłkę i wskazuje możliwość lokalnego ratunku.
- **Dowód** — Test utraty połączenia.

## CL11

**Konflikt współpracy** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL10](CL.md#cl10)
- **Zakres** — Zastosuj przyjętą w ADR regułę dla usunięcia, przeniesienia i równoczesnej zmiany.
- **Odbiór** — Trzej klienci dostarczają operacje w różnej kolejności. Zgodne końcowe dokumenty.
- **Próba negatywna** — Konflikt nierozwiązywalny zachowuje obie propozycje.
- **Dowód** — Test zbieżności.

## CL12

**Magazyn obiektów** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL09](CL.md#cl09)
- **Zakres** — Ograniczaj wysyłkę rozmiarem i zakresem projektu. Sprawdzaj hash po wznowieniu.
- **Odbiór** — Wznów przerwany duży plik od potwierdzonej części i otwórz z drugiego urządzenia.
- **Próba negatywna** — Uszkodzony fragment nie aktualizuje odwołania.
- **Dowód** — Test integralności.

## CL13

**Kopie chmurowe** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL12](CL.md#cl12)
- **Zakres** — Zamroź docelowy czas odtworzenia i dopuszczalną utratę danych przed próbą.
- **Odbiór** — Odtwórz izolowany zespół z rewizjami i uprawnieniami. Zmierz oba cele.
- **Próba negatywna** — Uszkodzona najnowsza kopia pozwala wybrać starszą i ujawnia różnicę.
- **Dowód** — Protokół odtworzenia.

## CL14

**Dostęp gościa** · [M6-09](../V4.md#m6-09) · P1 · Cloud

- **Wymaga** — [CL06](CL.md#cl06)
- **Zakres** — Wydawaj dostęp do konkretnej rewizji lub bieżącego dokumentu z widoczną różnicą.
- **Odbiór** — Gość komentuje, nie zmienia projektu ani nie widzi listy zespołu.
- **Próba negatywna** — Odwołanie linku blokuje dalsze pobrania także miniatur.
- **Dowód** — Test uprawnień.

## CL15

**Akceptacje** · [M6-09](../V4.md#m6-09) · P1 · Cloud

- **Wymaga** — [CL14](CL.md#cl14)
- **Zakres** — Przypisz recenzentów, wymagany zestaw zgód i skrót wersji.
- **Odbiór** — Zmiana po zatwierdzeniu otwiera ponowny przegląd i zachowuje wcześniejszy dowód.
- **Próba negatywna** — Zgoda dla starej rewizji nie zatwierdza nowej.
- **Dowód** — Historia decyzji.

## CL16

**Uprawnienia planu** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL06](CL.md#cl06)
- **Zakres** — Rozdziel funkcje lokalne, role i limity usług w wersjonowanym katalogu.
- **Odbiór** — Zmiana planu aktualizuje tylko usługi przypisanej organizacji.
- **Próba negatywna** — Awaria rozliczeń nie blokuje plików lokalnych.
- **Dowód** — Test tabeli uprawnień.

## CL17

**Rozpoczęcie subskrypcji** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL16](CL.md#cl16)
- **Zakres** — W środowisku testowym pokaż plan, walutę, okres i przyszłą kwotę przed potwierdzeniem.
- **Odbiór** — Potwierdzone zdarzenie aktywuje jeden okres dla właściwego zespołu.
- **Próba negatywna** — Powrót z anulowanego formularza nie aktywuje usługi.
- **Dowód** — Symulacja zakupu.

## CL18

**Zdarzenia rozliczeń** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL17](CL.md#cl17)
- **Zakres** — Weryfikuj podpisy, unikalność i kolejność, uzgadniaj z aktualnym stanem operatora.
- **Odbiór** — Wyślij to samo zdarzenie trzy razy i starsze po nowszym. Jeden prawidłowy skutek.
- **Próba negatywna** — Niepoprawny podpis nie zmienia uprawnień.
- **Dowód** — Test powtórzeń.

## CL19

**Miejsca i proporcje** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL18](CL.md#cl18)
- **Zakres** — Rozróżnij aktywnych edytorów, oczekujące zaproszenia i recenzentów według zatwierdzonej taryfy.
- **Odbiór** — Pokaż wyliczenie zmiany w połowie okresu w najmniejszych jednostkach waluty.
- **Próba negatywna** — Równoległe zmiany nie naliczają dwukrotnie tej samej osoby.
- **Dowód** — Scenariusz rachunku.

## CL20

**Faktury i korekty** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL18](CL.md#cl18)
- **Zakres** — Przygotuj historię dokumentów, dane nabywcy, walutę i powiązanie z operatorem.
- **Odbiór** — Uprawniony administrator pobiera testową fakturę i powiązaną korektę.
- **Próba negatywna** — Zwykły członek ani inny zespół nie otrzymują pliku.
- **Dowód** — Zanonimizowany przykład.

## CL21

**Nieudana płatność** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL18](CL.md#cl18)
- **Zakres** — Zdefiniuj stan zaległości, ponowienie i koniec okresu przejściowego.
- **Odbiór** — Symuluj odmowę i późniejsze potwierdzenie. Uprawnienia wracają jednokrotnie.
- **Próba negatywna** — Nie usuwaj dokumentów wskutek pojedynczej odmowy.
- **Dowód** — Oś czasu.

## CL22

**Rezygnacja i eksport** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL21](CL.md#cl21)
- **Zakres** — Pokaż datę końca dostępu, sposób pobrania danych i regułę retencji przed rezygnacją.
- **Odbiór** — Odwołanie subskrypcji kończy odnowienia, wyeksportowany plik otwiera się lokalnie.
- **Próba negatywna** — Powtórne żądanie nie tworzy kolejnej operacji.
- **Dowód** — Test zakończenia.

## CL23

**Kredyty AI** · [M6-08](../V4.md#m6-08) · P0 · Cloud

- **Wymaga** — [CL16](CL.md#cl16), [AI04](AI.md#ai04)
- **Zakres** — Prowadź rejestr rezerwacji, zużycia i zwolnień. Oddziel BYOK od usługi zarządzanej.
- **Odbiór** — Dwa równoległe zadania nie przekraczają salda. Użycie własnego klucza nie obciąża kredytów platformy.
- **Próba negatywna** — Niepewny wynik trafia do uzgodnienia, bez drugiego obciążenia.
- **Dowód** — Bilans operacji.

## CL24

**Limity i ostrzeżenia** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL23](CL.md#cl23)
- **Zakres** — Rozdziel zajętość, transfer, kredyty i limity dzienne z precyzyjnym okresem.
- **Odbiór** — Przy progu pokaż prognozę i działania, po przekroczeniu zablokuj tylko nową kosztowną operację.
- **Próba negatywna** — Opóźniony licznik nie uruchamia automatycznego zakupu.
- **Dowód** — Test granic.

## CL25

**SSO przedsiębiorstw** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL06](CL.md#cl06), [CL04](CL.md#cl04)
- **Zakres** — Obsłuż wybrany profil SAML lub OIDC, zweryfikuj organizację i przypisania grup.
- **Odbiór** — Przetestuj logowanie, rotację certyfikatu i bezpieczną ścieżkę odzyskania administratora.
- **Próba negatywna** — Błędny odbiorca lub wygasłe potwierdzenie odrzucone.
- **Dowód** — Test dostawcy próbnego.

## CL26

**Cykl życia pracownika** · [M6-08](../V4.md#m6-08) · P1 · Cloud

- **Wymaga** — [CL25](CL.md#cl25)
- **Zakres** — Mapuj grupy i dezaktywację z katalogu organizacji oraz przypisanie plików po odejściu.
- **Odbiór** — Wyłączenie pracownika usuwa sesje i rolę tylko w danej organizacji.
- **Próba negatywna** — Powtórna synchronizacja nie odtwarza cofniętych uprawnień.
- **Dowód** — Test odejścia.

## CL27

**Panel pomocy** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL06](CL.md#cl06), [CL04](CL.md#cl04)
- **Zakres** — Domyślnie pokazuj wyłącznie stan usług. Dostęp do treści wymaga celu, zgody i terminu.
- **Odbiór** — Pracownik wsparcia diagnozuje zadanie po ID bez otwierania pliku.
- **Próba negatywna** — Po wygaśnięciu uprawnienia dalszy dostęp zablokowany i zapisany.
- **Dowód** — Rejestr dostępu.

## CL28

**Audyt organizacji** · [M6-09](../V4.md#m6-09) · P1 · Cloud

- **Wymaga** — [CL27](CL.md#cl27)
- **Zakres** — Zapewnij filtrowanie i eksport zmian ról, udostępnień, operacji AI i zdarzeń administracyjnych.
- **Odbiór** — Porównaj kolejność i ID zdarzeń z wykonanym scenariuszem.
- **Próba negatywna** — Brak uprawnienia blokuje eksport, dane nie zawierają treści plików.
- **Dowód** — Próbny raport.

## CL29

**Monitoring i SLA** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [CL13](CL.md#cl13)
- **Zakres** — Zdefiniuj miary dostępności, wieku kolejki, opóźnienia i czasu naprawy. Ustal cele przed ofertą.
- **Odbiór** — W środowisku testowym zatrzymaj synchronizację, sprawdź alarm i odtworzenie.
- **Próba negatywna** — Awaria monitoringu jest osobnym alarmem. Brak danych nie oznacza dostępności.
- **Dowód** — Raport ćwiczenia.

## CL30

**Rozliczenia marketplace** · [M9-01](../V4.md#m9-01) · P2 · Cloud

- **Wymaga** — [CL18](CL.md#cl18), [GO19](GO.md#go19), [GO20](GO.md#go20)
- **Zakres** — Zaprojektuj podział ceny, prowizji, zwrotu i wypłaty w oddzielnej księdze próbnej.
- **Odbiór** — Zakup i pełny zwrot bilansują wszystkie strony według wersji zasad.
- **Próba negatywna** — Spór wstrzymuje wypłatę dotyczącą transakcji, bez podwójnego zwrotu.
- **Dowód** — Bilans testowy.
