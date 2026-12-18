# SE · Bezpieczeństwo, prawa i wydania

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Bezpieczeństwo i właściciel produktu. Przegląd prawny, umowy i polityki wymagają odrębnej decyzji. Operuj na testowych kontach. W publicznym PR zamieść jedynie zanonimizowane wyniki.

## SE01

**Rejestr pochodzenia** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Połącz kod, fonty, grafiki i szablony z autorem, wersją, licencją oraz miejscem dystrybucji.
- **Odbiór** — Dla każdego składnika wydania wskaż zapis i właściwe informacje w paczce.
- **Próba negatywna** — Składnik o nieustalonych prawach wyklucz z dystrybucji do wyjaśnienia.
- **Dowód** — SBOM i wykaz materiałów.

## SE02

**Źródła wdrożenia AGPL** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [SE01](SE.md#se01)
- **Zakres** — Powiąż obraz wdrożenia z dokładnym źródłem, zmianami, skryptami i instrukcją budowy. Udostępnij widoczny odnośnik.
- **Odbiór** — Z anonimowej sesji pobierz bez opłaty źródła tej wersji, zbuduj i sprawdź funkcje względem wdrożenia.
- **Próba negatywna** — Po rollbacku link musi prowadzić do poprzedniego artefaktu. Brak pliku blokuje publikację.
- **Dowód** — SHA, adres artefaktu i log czystej budowy.

## SE03

**Prawa do wkładów** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [SE01](SE.md#se01)
- **Zakres** — Przygotuj dla prawnika wariant CLA, zakres zgód i ścieżkę potwierdzania uprawnień firmy lub autora.
- **Odbiór** — Na przykładowym PR rozróżnij wkład wyłącznie AGPL od wkładu z osobną zgodą na inne licencjonowanie.
- **Próba negatywna** — Bez wymaganych uprawnień nie włączaj wkładu do alternatywnej oferty. Dane podpisów trzymaj prywatnie.
- **Dowód** — Zanonimizowana macierz zgód.

## SE04

**Granica komercyjna** · [M5-03](../V4.md#m5-03) · P0 · Cloud

- **Wymaga** — [SE03](SE.md#se03)
- **Zakres** — Zinwentaryzuj linkowanie, API, wdrożenia i dystrybucję modułów. Przed osobną ofertą uzyskaj ocenę właściwych praw.
- **Odbiór** — Dla każdego planowanego pakietu wskaż objęty kod, właściciela decyzji i warunki wydania.
- **Próba negatywna** — Brak oceny wstrzymuje daną ofertę, nie zmienia licencji istniejących kopii.
- **Dowód** — Rejestr decyzji bez umów.

## SE05

**Marka i oficjalna dystrybucja** · [M5-05](../V4.md#m5-05) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Zleć sprawdzenie nazwy, logo, klas i terytoriów oraz przygotuj zasady odróżniania forków.
- **Odbiór** — Użytkownik odróżnia oficjalny build po podpisie i domenie. Udokumentuj decyzję o zgłoszeniu.
- **Próba negatywna** — Nie deklaruj rejestracji przed uzyskaniem potwierdzenia. Wydatki osobno.
- **Dowód** — Lista kanałów i decyzja.

## SE06

**Prywatność** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Zmapuj dane lokalne, opcjonalne żądania do dostawców, logi, kopie, cele i terminy retencji.
- **Odbiór** — Dla każdej kategorii wskaż odbiorcę, podstawę do weryfikacji i sposób realizacji usunięcia.
- **Próba negatywna** — Nieznany przepływ wyłącz przed udostępnieniem.
- **Dowód** — Rejestr przepływów i przegląd.

## SE07

**Raport awarii za zgodą** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [SE06](SE.md#se06)
- **Zakres** — Domyślnie przechowuj diagnostykę lokalnie, pokaż użytkownikowi zakres i zredagowaną treść.
- **Odbiór** — Umieść testowy sekret, ścieżkę i nazwę klienta w błędzie. Nie mogą znaleźć się w raporcie.
- **Próba negatywna** — Anulowanie lub wycofanie zgody usuwa oczekujące wysyłki.
- **Dowód** — Przechwycona próbka.

## SE08

**Eksport i usunięcie konta** · [M6-09](../V4.md#m6-09) · P0 · Cloud

- **Wymaga** — [SE06](SE.md#se06), [CL13](CL.md#cl13)
- **Zakres** — Rozdziel pliki prywatne od zasobów organizacji. Zdefiniuj kolejkę usunięcia z replik i kopii.
- **Odbiór** — Na sztucznym koncie pobierz dane, usuń je i sprawdź zachowanie po odtworzeniu backupu.
- **Próba negatywna** — Zablokowany obowiązkiem retencji zakres jawnie opisz i odseparuj.
- **Dowód** — Raport operacji bez danych.

## SE09

**Granice parserów** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [RS07](RS.md#rs07)
- **Zakres** — Ustal limity rozmiaru po rozpakowaniu, liczby plików, zagnieżdżenia i czasu dla archiwów oraz SVG.
- **Odbiór** — Sprawdź poprawny plik na granicy i próbkę tuż powyżej. Zatrzymaj przed zapisem.
- **Próba negatywna** — Konflikt ścieżek po normalizacji unieważnia całą paczkę.
- **Dowód** — Korpus i pomiary zasobów.

## SE10

**Izolacja podglądu** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Oddziel generowane HTML od sesji edytora. Zdefiniuj politykę zasobów i wiadomości.
- **Odbiór** — Testowy podgląd pokazuje projekt bez dostępu do danych roboczych i tokenów.
- **Próba negatywna** — Nieznane pochodzenie komunikatu jest ignorowane, zapis dokumentu bez zmian.
- **Dowód** — Test izolacji.

## SE11

**Dostęp do usług** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [AI08](AI.md#ai08)
- **Zakres** — Ogranicz dozwolone cele połączeń, sprawdzaj zmianę adresu i rozdziel uprawnienia klientów.
- **Odbiór** — Dozwolony lokalny model działa tylko dla właściwego profilu. Odwołanie kończy sesję.
- **Próba negatywna** — Przekierowanie poza zakres zatrzymuje dane i nagłówki autoryzacji.
- **Dowód** — Testy odmowy.

## SE12

**Sekrety wydania** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozdziel uprawnienia CI dla forków i publikacji, udokumentuj rotację i wycofanie testowego klucza.
- **Odbiór** — PR z kopii przechodzi testy bez sekretów. Po rotacji poprzedni testowy klucz nie działa.
- **Próba negatywna** — Brak podpisu lub niewłaściwe środowisko blokuje etap wydania.
- **Dowód** — Macierz uprawnień CI.

## SE13

**Łańcuch dostaw** · [M5-03](../V4.md#m5-03) · P0 · Alfa

- **Wymaga** — [SE12](SE.md#se12)
- **Zakres** — Przypnij zależności i narzędzia wydania, sprawdź sumy artefaktów i rozbieżności względem zatwierdzonego zestawu.
- **Odbiór** — Czysta budowa odtwarza inwentarz. Każda różnica ma uzasadnienie i właściciela.
- **Próba negatywna** — Niezgodna suma uniemożliwia publikację pakietu.
- **Dowód** — Protokół weryfikacji.

## SE14

**Obsługa incydentu** · [M5-05](../V4.md#m5-05) · P0 · Alfa

- **Wymaga** — [SE07](SE.md#se07)
- **Zakres** — Ustal prywatny kanał zgłoszeń, dyżur, klasy ryzyka, komunikację, wycofanie i ponowną weryfikację.
- **Odbiór** — Przeprowadź ćwiczenie z przykładowym wyciekiem i udokumentuj czasy decyzji.
- **Próba negatywna** — Niedostępność właściciela uruchamia zastępstwo. Brak danych użytkownika w publicznym opisie.
- **Dowód** — Protokół ćwiczenia.

## SE15

**Odwołanie rozszerzenia** · [M9-01](../V4.md#m9-01) · P0 · Później

- **Wymaga** — warunków pakietu
- **Zakres** — Przypisz wersji zakres możliwości, podpis i mechanizm bezpiecznego wyłączenia.
- **Odbiór** — Wycofaj testową wersję, uruchom projekt bez wtyczki i zachowaj dane jej węzłów.
- **Próba negatywna** — Bez połączenia pokaż wiek reguł zaufania i odmów nowych uprawnień.
- **Dowód** — Test instalacji i wycofania.
