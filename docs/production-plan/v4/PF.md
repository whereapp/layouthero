# PF · Silnik, renderowanie i szybkość

[Katalog V4](../V4.md) · [Kolejność i zasady odbioru](README.md) · [Status w #2](https://github.com/whereapp/layouthero/issues/2)

**Odpowiedzialność** — Rust, WASM i wydajność. Zmierz ścieżkę przed optymalizacją. Wybierz zmiany na podstawie profilu. Sprawdź równoważność obrazu po każdej zmianie.

## PF01

**Zagnieżdżone Fill** · [M2-01](../V4.md#m2-01) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozdziel wymiary zewnętrzne i dostępne wnętrze na każdym poziomie.
- **Odbiór** — Rodzic 320 z paddingiem 16 daje Fill 288. Jego padding 12 zostawia wnukowi 264. Przy 390 oczekuj 358 i 334.
- **Próba negatywna** — Powtórz po undo i zmianie osi. Zabroń ponownego odjęcia paddingu.
- **Dowód** — Tabela Rust i WASM.

## PF02

**Niezależna geometria** · [M2-01](../V4.md#m2-01) · P0 · Alfa

- **Wymaga** — [PF01](PF.md#pf01)
- **Zakres** — Zapisz ręcznie oczekiwane prostokąty 24 węzłów z wrap i grid w czterech szerokościach.
- **Odbiór** — Porównaj każdy identyfikator po zmianie gap i cofnięciu, także na granicy zawijania.
- **Próba negatywna** — Nie regeneruj oczekiwań badanym algorytmem. Różnica wskazuje pierwszy błędny węzeł.
- **Dowód** — Plik oczekiwań i diff.

## PF03

**Przyrostowy układ** · [M2-01](../V4.md#m2-01) · P0 · Alfa

- **Wymaga** — [PF02](PF.md#pf02)
- **Zakres** — Unieważniaj zmienione dzieci, zależne rodzeństwo i przodków do stabilnej granicy.
- **Odbiór** — Zmień napis w środku 5 tys. elementów. Wynik zgodny z pełnym obliczeniem, K07 p95 ≤8 ms dla układu przyrostowego.
- **Próba negatywna** — Przy niepewnej zależności wykonaj pełne obliczenie i policz takie przypadki.
- **Dowód** — Liczniki i czasy.

## PF04

**Koszt JS ↔ WASM** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozbij operację na kodowanie, transfer, layout, raster i prezentację.
- **Odbiór** — Odtwórz scenę 500 widocznych węzłów, podaj medianę i p95 każdego etapu i całości.
- **Próba negatywna** — Zapisz również nieudane próbki i liczbę bajtów. Nie przeliczaj samego layoutu na FPS.
- **Dowód** — Profil przeglądarki.

## PF05

**Bufor obrazu** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Zastąp Base64 na ścieżce interakcji buforem pikseli i ustal jego właściciela.
- **Odbiór** — Porównaj hash obrazu i liczbę kopii przed oraz po dla 100 klatek.
- **Próba negatywna** — Po wzroście pamięci WASM odśwież widok przed odczytem.
- **Dowód** — Profil alokacji i piksele.

## PF06

**Przesyłanie zmian** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Wyślij rewizję i zmienione pola zamiast pełnego dokumentu w każdej klatce.
- **Odbiór** — Przesuwaj jeden z 5000 elementów, porównaj bajty i wynik z pełnym snapshotem.
- **Próba negatywna** — Brakujący numer rewizji wymusza pełną synchronizację.
- **Dowód** — Ślad komunikatów.

## PF07

**Brudne prostokąty** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Połącz stare i nowe granice z obrysem, maską i cieniem.
- **Odbiór** — Przesuń kartę na wzorzystym tle. Brak śladów względem pełnego przerysowania.
- **Próba negatywna** — Dla nieznanego zasięgu efektu odśwież całą powierzchnię.
- **Dowód** — Mapa obszarów i diff.

## PF08

**Odrzucanie poza widokiem** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF07](PF.md#pf07)
- **Zakres** — Indeksuj widoczne ramki z marginesem efektów.
- **Odbiór** — W 50 tys. węzłów pokaż 500 i policz faktycznie narysowane. Porównaj z pełnym renderem.
- **Próba negatywna** — Obiekt spoza widoku rzucający widoczny cień musi pozostać.
- **Dowód** — Statystyki i zrzut.

## PF09

**Cache tekstu** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Klucz uwzględnia font, osie, język, kierunek, szerokość i treść.
- **Odbiór** — Powtórz pomiar akapitu, zmień jeden parametr i sprawdź unieważnienie.
- **Próba negatywna** — Po doładowaniu fontu nie używaj metryk zastępczych.
- **Dowód** — Test trafień i chybień.

## PF10

**Cache geometrii** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Oddziel kształt od transformacji, ogranicz rozmiar i usuwaj najdawniej używane wpisy.
- **Odbiór** — 100 przesunięć nie przebudowuje tej samej krzywej. Zmiana punktu przebudowuje ją raz.
- **Próba negatywna** — Po usunięciu wpisu raster odtwarza się identycznie.
- **Dowód** — Liczniki teselacji.

## PF11

**Kolejkowanie klatek** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Scal ruch wskaźnika do ostatniej pozycji na klatkę i zachowaj końcowe zdarzenie.
- **Odbiór** — Przeciągnij, puść przed następną klatką. Pozycja końcowa dokładna, jedna operacja historii.
- **Próba negatywna** — Po utracie wskaźnika przywróć spójny stan.
- **Dowód** — Ślad wejścia.

## PF12

**Budżet interakcji K07** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF11](PF.md#pf11)
- **Zakres** — Mierz klatki widoczne, rysowanie i opóźnienie komendy oddzielnie przy 1440 × 900.
- **Odbiór** — Dla 500 elementów pan, zoom i drag raportuj osobno. Cele p95 ≤16,7 ms klatka, ≤12 ms rysowanie, <100 ms komenda.
- **Próba negatywna** — Niespełniony próg pozostaje otwarty nawet przy dobrej średniej.
- **Dowód** — Surowe czasy i sprzęt.

## PF13

**Skala edytora** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF12](PF.md#pf12)
- **Zakres** — Zmierz otwarcie, zaznaczenie, edycję i zapis w UI dla 500, 5k i 50k.
- **Odbiór** — Dla każdego rozmiaru podaj p95, pamięć i czas pierwszej interakcji. 50k to test obciążeniowy.
- **Próba negatywna** — Timeout raportuj osobno z ostatnim działającym krokiem.
- **Dowód** — Macierz UI i CLI.

## PF14

**Wirtualizacja warstw** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF13](PF.md#pf13)
- **Zakres** — Renderuj tylko widoczne wiersze z buforem i zachowaj logiczny fokus.
- **Odbiór** — Przejdź do ostatniej z 5000 warstw, sprawdź aktywny wiersz i liczbę węzłów DOM.
- **Próba negatywna** — Zwinięcie rodzica przenosi fokus na niego.
- **Dowód** — Profil DOM i klawiatury.

## PF15

**Limity K12** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF04](PF.md#pf04)
- **Zakres** — Przed próbą ustal po pilotażu liczbowe budżety zimnego startu, pamięci i eksportu na klasę sprzętu.
- **Odbiór** — Zamroź limity, porównaj zimny i ciepły start identycznej sceny.
- **Próba negatywna** — Brak limitu lub sprzętu oznacza brak oceny dla tej klasy.
- **Dowód** — Wersjonowany profil budżetów.

## PF16

**Wycieki zasobów** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF15](PF.md#pf15)
- **Zakres** — Otwórz i zamknij 30 razy projekt z obrazami, zwalniając bitmapy, listenery i bufory.
- **Odbiór** — Porównaj stabilny i szczytowy RSS, stertę i aktywne uchwyty z budżetem.
- **Próba negatywna** — Rosnący trend przypisz do zatrzymanych obiektów.
- **Dowód** — Migawki pamięci.

## PF17

**Utrata GPU** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Odtwórz urządzenie i bufory z ostatniej rewizji lub przełącz na CPU.
- **Odbiór** — Wymuś utratę kontekstu w trakcie edycji. Dokument i zaznaczenie pozostają dostępne.
- **Próba negatywna** — Gdy ponowienie zawodzi, pokaż tryb awaryjny i eksport ratunkowy.
- **Dowód** — Test utraty urządzenia.

## PF18

**Zgodność CPU i GPU** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF17](PF.md#pf17)
- **Zakres** — Zamroź fonty, profil barw i tolerancje przed porównaniem.
- **Odbiór** — Porównaj cienkie linie, maski i przezroczystości przy 1× i 2×.
- **Próba negatywna** — Nieobsługiwany backend raportuj oddzielnie od rozbieżności.
- **Dowód** — Mapa błędów.

## PF19

**Zmiana monitora** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Przelicz backing store i współrzędne po zmianie DPR bez modyfikacji projektu.
- **Odbiór** — Przenieś okno 1× → 2× → 1×. Klik trafia w ten sam narożnik.
- **Próba negatywna** — Przy chwilowej szerokości zero wstrzymaj render i wznów po przywróceniu.
- **Dowód** — Nagranie na dwóch ekranach.

## PF20

**Render z archiwum** · [M2-02](../V4.md#m2-02) · P0 · Alfa

- **Wymaga** — warunków pakietu
- **Zakres** — Rozwiąż SHA-256 zasobu do rzeczywistej bitmapy lub bezpiecznego SVG w UI i rendererze.
- **Odbiór** — Otwórz trzy szablony w pustym profilu offline. Zgodne obrazy, kadry i liczba użyć.
- **Próba negatywna** — Brak zasobu pokaż na warstwie z akcją ponownego podpięcia.
- **Dowód** — Zrzuty i manifest.

## PF21

**Trzy szerokości po imporcie** · [M2-06](../V4.md#m2-06) · P0 · Alfa

- **Wymaga** — [PF20](PF.md#pf20), [PF02](PF.md#pf02)
- **Zakres** — Porównaj każdy zestaw startowy przed i po odtworzeniu przy 390, 768 i 1440 px.
- **Odbiór** — Dziewięć par obrazów, identyczne ID i nadpisania. Zmień wariant klawiaturą i cofnij.
- **Próba negatywna** — Zmiana bazowej rewizji przez sam podgląd blokuje odbiór.
- **Dowód** — Macierz 3 × 3 i zapis klawiszy.

## PF22

**Dekodowanie zdjęć** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF15](PF.md#pf15)
- **Zakres** — Ogranicz liczbę równoległych dekoderów i używaj miniatur dla małych widoków.
- **Odbiór** — Wczytaj album o znanych rozmiarach. Pełny eksport nadal używa oryginału.
- **Próba negatywna** — Anulowanie zwalnia kolejkę i odrzuca spóźnione wyniki.
- **Dowód** — Profil kolejki.

## PF23

**Obliczenia w tle** · [M5-04](../V4.md#m5-04) · P1 · Alfa

- **Wymaga** — [PF11](PF.md#pf11)
- **Zakres** — Wydziel kosztowne zadanie poza obsługę wejścia i oznacz wynik rewizją.
- **Odbiór** — Podczas eksportu zmień zaznaczenie. Edytor odpowiada, eksport należy do pierwotnej rewizji.
- **Próba negatywna** — Awaria procesu roboczego nie usuwa dokumentu.
- **Dowód** — Ślad wątku głównego.

## PF24

**Gesty platformowe** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF12](PF.md#pf12)
- **Zakres** — Rozdziel przewijanie, pinch i zoom przeglądarki na macOS, Windows i Linux.
- **Odbiór** — Na fizycznym gładziku w Safari i drugim systemie sprawdź stabilność punktu pod kursorem.
- **Próba negatywna** — Podwójne zdarzenie nie wykonuje dwóch powiększeń. Zachowaj systemowe skróty.
- **Dowód** — Nagranie i wersje systemów.

## PF25

**Regresje wydajności** · [M5-04](../V4.md#m5-04) · P0 · Alfa

- **Wymaga** — [PF12](PF.md#pf12), [PF15](PF.md#pf15)
- **Zakres** — Porównuj bazę i kandydata na tym samym sprzęcie, zestawie i wersji przeglądarki.
- **Odbiór** — Celowo spowolniony build przekracza zamrożony limit i wskazuje etap.
- **Próba negatywna** — Niezgodny profil maszyny daje wynik nieporównywalny.
- **Dowód** — Dwa raporty i decyzja CI.
