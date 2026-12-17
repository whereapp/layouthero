# C0-04: Baseline First-Run UX and Switching Friction

**Task**: Observe 5 direct tool onboarding journeys where accessible, document actual clicks/time/errors and 5 interviews or mark unavailable; own V3.1 reference mapping.

**Generated**: 2026-12-17T11:45:00Z
**Researcher**: Research sub-agent
**Source Policy**: E0 (source declarations) and U (unavailable) per C0-01 manifest; no paid access, no user-data login, no private material, no competitor assets used; bez kontaktów zewnętrznych.

---

## 1. Liczba wywiadów (faktyczna)

**Przeprowadzono 0 wywiadów.**

Wszystkie cytowane źródła to relacje zewnętrzne (recenzje, audyty, posty na forach, case study, przechwycenia ekranu) — żadne nie jest wywiadem przeprowadzonym przez badacza. Zgodnie z zasadą „bez kontaktów zewnętrznych” nie podjęto żadnych rozmów i nie planuje się ich. Kryterium C0-04 „5 wywiadów lub oznacz niedostępność” jest zatem niespełnione z powodu niedostępności wywiadów, a nie przez zastąpienie ich treściami zewnętrznymi.

| Źródło | Rodzaj | Czy wywiad własny |
|--------|--------|-------------------|
| Suchetana Bauri (OpenPencil) | recenzja zewnętrzna | Nie |
| XDA Developers (OpenPencil) | recenzja zewnętrzna | Nie |
| AnchorTerminal Arbiter Review (pen.dev) | audyt zewnętrzny | Nie |
| UXMagic Review (pen.dev) | recenzja zewnętrzna | Nie |
| @fnetx (Penpot) | post na forum społeczności | Nie |
| astrojuanlu (Penpot) | post na forum społeczności | Nie |
| Michel_Parmentier (Penpot) | post na forum społeczności | Nie |
| Screenrove capture (Penpot) | przechwycenie ekranu zewnętrzne | Nie |
| Timothy Yang (Figma) | relacja pierwszego użycia przez inną osobę | Nie |
| UserOnboarding Academy (Figma) | teardown zewnętrzny | Nie |
| Emily (Sketch) | case study zewnętrzne 2021-22 | Nie |
| sandeep K. / G2 / Capterra (Sketch) | recenzje zewnętrzne | Nie |
| Dmitry Novikov / X (Sketch) | post w mediach społecznościowych | Nie |

---

## 2. Executive Summary — stan ścieżek per narzędzie

| Narzędzie | Stan ścieżki (C0-04) | Konto wymagane | Ręczne testowanie w tym env. | Wywiady własne | Źródło danych |
|-----------|----------------------|----------------|------------------------------|----------------|---------------|
| OpenPencil | Dostępna (browser, bez konta) | Nie (browser) | Nie — cloud.openpencil.dev/ = HTTP 404 (pierwszy blokad); app.openpencil.dev/ = powłoka SPA (przestarzała); edytor nie osiągnięty | 0 | E0 dokumentacja + E0 własne pomiary http-source-check + E1 recenzje zewnętrzne |
| pen.dev | Częściowa (dokumentacja tylko) | Tak | Nie — konto zabronione polityką | 0 | E0 dokumentacja + E1 recenzje/audyt zewnętrzne |
| Penpot | Częściowa (cloud, konto wymagane) | Tak | Nie — brak kontenera Docker, przechwycenie pre-2.20 | 0 | E0 release notes + E1 Screenrove + posty społeczności |
| Figma | Częściowa (web, konto + CAPTCHA) | Tak | Nie — tworzenie konta zabronione | 0 | E1 teardown + relacja pierwszego użycia (zewnętrzne) |
| Sketch | **Niedostępna (U)** | Tak | Nie — wyłącznie macOS, brak dostępu/licencji | 0 | E0 dokumentacja + E1 case study + recenzje zewnętrzne |

**Uwaga do kryterium C0-04**: „Observe 5 direct tool onboarding journeys where accessible” — bezpośrednia obserwacja własna nie została przeprowadzona dla żadnego narzędzia (brak rąk własnych w środowisku, konto zabronione, brak macOS). Ścieżki są udokumentowane jako rekonstrukcje z dokumentacji lub relacje zewnętrzne, nie jako własne obserwacje. Żadne kryterium nie jest sztucznie zamknięte jako „zrealizowane”, gdzie dowody tego nie potwierdzają.

---

## 3. Separacja dowodów per narzędzie

Poniżej dla każdego narzędzia oddzielono: faktyczne obserwacje własne, relacje zewnętrzne, estymaty, hipotezy i niedostępne dane.

### 3.1 OpenPencil (v0.18.0 stable / v0.19.0-beta.1)

**Stan ścieżki**: zadeklarowana przez dostawcę (E0) jako dostępna (browser, bez konta do podstawowej edycji). Pomiar własny E0: cloud.openpencil.dev/ → HTTP 404 (pierwszy blokad), app.openpencil.dev/ → HTTP 200 tylko powłoka SPA (przestarzała per docs). Działający edytor bez konta nie został osiągnięty — „bez konta" pozostaje deklaracją E0, nie obserwacją własną. Desktop/CLI niedostępne do testu ręcznego w tym środowisku.

**Faktyczne obserwacje własne**: brak (0). Ścieżka zrekonstruowana z dokumentacji E0, nie obserwowana własnoręcznie.

**Relacje zewnętrzne**:
- Suchetana Bauri (recenzja, lis 2026): edytor znajomy użytkownikowi Figmy; konfiguracja AI jest częścią produktu; wybór dostawcy/modelu widoczny, ale elastyczność sprawia, że konfiguracja staje się częścią doświadczenia; nie przeszła desktopowego onboardingu własnoręcznie.
- XDA Developers (recenzja, maj 2026): bliżej prawdziwej alternatywy dla Figmy niż się spodziewano; brakuje prototypowania; AI przez Ctrl+J w bocznym panelu po podaniu klucza API; brak konta; problem z kluczem Anthropic na początku, OpenRouter działał; 8 promptów kosztowało 50 centów.

**Estymaty (z dokumentacji E0, nie pomiary)**:
- Do pierwszego zapisanego projektu (browser): ~8 kliknięć, ~20 sekund (Welcome → Demo tour → F frame → R rectangle → T text → Esc → ⌘S)
- Wszystkie czasy i kliknięcia to estymaty z dokumentacji, oznaczone `timeIsEstimate: true` w JSON.

**Hipotezy** (nie potwierdzone pomiarem): browserowy tryb OpenPencil bez konta może służyć jako porównawczy guest-mode dla V3.1.

**Niedostępne dane**: ręczne testowanie bieżącej wersji 0.18.0/0.19.0-beta.1 w tym środowisku; rzeczywiste czasy i kliknięcia zmierzone własnoręcznie.

### 3.2 pen.dev (desktop v2.0.2 / CLI v0.3.24)

**Stan ścieżki**: częściowa — dostępna wyłącznie dokumentacja E0, bez testu ręcznego.

**Faktyczne obserwacje własne**: brak (0).

**Relacje zewnętrzne**:
- AnchorTerminal Arbiter Review (audyt, paź 2026): darmowy plan bez karty w zestawieniu z kodem weryfikacyjnym e-mail; MCP serwer nie wymaga poświadczeń, ale sięga do zalogowanej aplikacji desktopowej na tym samym komputerze; właściciel musi włączyć każdego klienta w Settings → MCP i zrestartować; rejestracja: e-mail, imię, użytkownik, bez kroku karty w udokumentowanym przepływie.
- UXMagic Review (wrz 2026): konfiguracja jako przełącznik — zainstaluj Claude Code, włącz Claude Code CLI pod Settings → MCP, zrestartuj; panel zużycia kontekstu z szacunkowym kosztem przy stawkach API (dokumentacja opisuje jako szacunek, nie fakturę).

**Estymaty (z dokumentacji E0, nie pomiary)**:
- Do pierwszego zapisanego projektu (z AI): ~15–20 kliknięć, 2–3 minuty (konto + konfiguracja AI wymagane)
- Wszystkie czasy i kliknięcia to estymaty z dokumentacji.

**Hipotezy** (nie potwierdzone pomiarem): wymuszony konto i kolejność połączenia MCP mogą zwiększać tarcie wechselu względem V3.1.

**Niedostępne dane**: ręczne testowanie w tym środowisku (konto zabronione, brak instalacji); rzeczywiste czasy i kliknięcia zmierzone własnoręcznie.

### 3.3 Penpot (v2.20, grudzień 2026)

**Stan ścieżki**: częściowa — cloud dostępny, ale konto wymagane; brak testu ręcznego w tym środowisku.

**Faktyczne obserwacje własne**: brak (0).

**Relacje zewnętrzne**:
- Screenrove capture (paź 2026, pre-2.20): 14-krokowa ścieżka główna (40 ekranów): Konto → Ankieta → Zespół → Projekt → Przestrzeń robocza; cookie banner najpierw; modal ankiety zasłonięty przez karuzelę bibliotek na 1680×1050; última opcja „Other” ukryta; board preselect — pierwszy prostokąt tworzy Board; crash zakładki przy ~3 GB RAM na maszynie 8 GB.
- @fnetx (post na forum, kwi 2026): przytłaczające, hałaśliwe; modal ankiety przyzywa uwagę, ale jest zakryty przez bibliotekę; musiał przejść w pełny ekran, by zobaczyć opcję „Other”; nie rozumie „Drafts”, podwójnego Mainmenu, 404 po kliknięciu; crash zakładki przy ~3 GB RAM na 8 GB notebooku.
- astrojuanlu (post, lut 2024): brak quickstart tutoriala; prosi o „stwórz swoją pierwszą aplikację w 10 minut”.
- Michel_Parmentier (post, paź 2022): stroma krzywa uczenia się na początku.

**Estymaty (z przechwycenia zewnętrznego E1, nie pomiary własne)**:
- Do pierwszego boarda: ~14 kroków, 1–2 minuty (jeśli nie zawiedzie pamięć/okluzja)
- Wszystkie czasy i kliknięcia to estymaty z przechwycenia zewnętrznego.

**Hipotezy** (nie potwierdzone pomiarem): okluzja modułowa i presja pamięci mogą zwiększać tarcie wechselu względem V3.1.

**Niedostępne dane**: ręczne testowanie w tym środowisku (brak kontenera Docker zgodnie z polityką); rzeczywiste czasy i kliknięcia zmierzone własnoręcznie; aktualny UI wersji 2.20 (przechwycenie sprzed release'u).

### 3.4 Figma (Starter free, web app, listopad 2026)

**Stan ścieżki**: częściowa — web dostępny (Starter), ale konto + 3-rundowa CAPTCHA + weryfikacja e-mail wymagane; tworzenie konta zabronione polityką zadania.

**Faktyczne obserwacje własne**: brak (0).

**Relacje zewnętrzne**:
- UserOnboarding Academy (teardown, lis 2026): rejestracja w modalu nad stroną główną, potem 3-rundowa CAPTCHA i link e-mail przed cokolwiek innego; 6 ekranów setupu, pierwsze 4 z podglądem na żywo; ekran planu niepreselektowany; pominięcie ostatniego ekranu otwiera pusty plik projektowy; powitanie dotyczy agenta AI i warstw kodu, a nie wybranej roli; pierwszą klatkę i tekst użytkownik znajduje sam.
- Timothy Yang (relacja pierwszego użycia, lis 2026): Mobile app → 8 ekranów naraz, zoom 22%; pusty płótno mimo wyboru App; 3 wyskakujące okienka w mniej niż minutę; pytanie „co chcesz stworzyć” zadawane dwa razy.

**Estymaty (z relacji zewnętrznych, nie pomiary własne)**:
- Do pierwszego tekstu w ramce: ~14 ekranów setupu + 3 wyskakujące okienka, 3–5 minut
- Wszystkie czasy i kliknięcia to estymaty z relacji zewnętrznych.

**Hipotezy** (nie potwierdzone pomiarem): P-Gap weryfikacji e-mail i ankiety przed wartością mogą zwiększać tarcie wechselu względem V3.1.

**Niedostępne dane**: tworzenie konta Figma (zabronione polityką zadania); ręczne testowanie w tym środowisku; rzeczywiste czasy i kliknięcia zmierzone własnoręcznie.

### 3.5 Sketch (v2026.4.2, grudzień 2026) — niedostępne (U)

**Stan ścieżki**: **niedostępna (U)** zgodnie z kryterium C0-04 — wyłącznie macOS Sequoia 15.0+, brak wsparcia w VM, brak dostępu do macOS, brak licencji; konto wymagane. Oznaczono jako niedostępne, nie jako nieudane.

**Faktyczne obserwacje własne**: brak (0).

**Relacje zewnętrzne**:
- Emily (case study, 2021-22): oryginalny flow tworzył Workspace zaraz po rejestracji —造成ł zamęt („co to jest Workspace?”); redesign 2022 uprościł do 2 ekranów inkl. rejestracji, banerów signpostów zamiast wyskakujących okienek.
- sandeep K. (Capterra, lis 2026): rozpoczęcie proste, interfejs przyjazny; dostosowanie do nowego workflow i udostępnianie plików zajęło czas.
- Dmitry Novikov (X, cze 2026): onboarding sugeruje instalację niezbędnych bibliotek.
- Recenzje Capterra/G2 (lis 2026): wyłącznie macOS ogranicza współpracę z użytkownikami Windows; spowalnia przy dużych plikach; eksport UX (PNG zamiast SVG); tekst zbyt mały.

**Estymaty (z dokumentacji E0, nie pomiary)**:
- Do pierwszego płótna: ~6 kroków, 1–2 minuty (tylko na macOS)
- Wszystkie czasy i kliknięcia to estymaty z dokumentacji.

**Hipotezy** (nie potwierdzone pomiarem): wyłącznie macOS ogranicza vergleich z V3.1 (web + lokalny).

**Niedostępne dane**: ręczne testowanie (Linux host, brak macOS, brak licencji, aplikacja niedostępna w VM); rzeczywiste czasy i kliknięcia zmierzone własnoręcznie; aktualny UI wersji 2026.4.2.

### 3.6 Własne pomiary ścieżek publicznych (E0, HTTP, bez konta)

Zgodnie z kontraktem C0-01 rozpoczęto od oficjalnych publicznych ścieżek wejścia, bez konta, zakupów, kontaktu zewnętrznego i bez uruchamiania niezweryfikowanego oprogramowania. Dla każdego narzędzia wykonano jedno żądanie HTTP GET na oficjalnej stronie źródłowej i zanotowano faktycznie osiągnięty etap/status oraz zmierzony czas odpowiedzi osobno od czasu użytkownika. Czas użytkownika = n/d (brak interakcji użytkownika — nie wykonano żadnych akcji w interfejsie). Mierzono wyłącznie czas sieciowy/serwerowy: connect (TCP/TLS), starttransfer (TTFB) i total.

**Żadnych kliknięć nie wykonano.** Wywołanie HTTP ≠ kliknięcie i ≠ ukończony onboarding; nie przypisano kliknięć ani ukończonego onboardingu żadnemu wywołaniu HTTP. Wszystkie pomiary to źródło E0 (strona dostawcy, httpStatus zanotowany), nie obserwacja hands-on E1 (brak realnej akcji na produkcie, brak potwierdzonej wersji w aplikacji).

| Narzędź | URL (oficjalne wejście) | httpStatus | connect / TTFB / total | Etap faktycznie osiągnięty | Pierwszy blokad | evidenceLevel | surowe dowody |
|---------|-------------------------|------------|------------------------|----------------------------|-----------------|---------------|---------------|
| OpenPencil browser | https://cloud.openpencil.dev/ | 404 | 13 ms / 65 ms / 65 ms | brak — strona zwróciła 404; powłoka edytora nie osiągnięta | cloud.openpencil.dev/ = HTTP 404 „404 Not Found" — oficjalna ścieżka przeglądarkowa bez konta nie serwuje edytora | E0 (http-source-check) | raw-evidence/op-cloud.* |
| OpenPencil app (przestarzałe) | https://app.openpencil.dev/ | 200 | 15 ms / 135 ms / 135 ms | tylko powłoka SPA (Vite, tytuł „OpenPencil"); docs E0 oznaczają jako przeniesione do cloud.openpencil.dev | — (lokalizacja przestarzała; edytor nie zweryfikowany) | E0 (http-source-check) | raw-evidence/op-app.* |
| OpenPencil dokumentacja | https://openpencil.dev/getting-started | 200 | 11 ms / 116 ms / 117 ms | strona E0 ładuje się (Getting Started | OpenPencil); deklaruje cloud.openpencil.dev bez konta — deklaracja dostawcy, nie obserwacja własna | — | E0 (http-source-check) | raw-evidence/op-docs.* |
| pen.dev | https://pen.dev/ | 200 | 81 ms / 266 ms / 288 ms | strona startowa ładuje się (przekierowanie na www.pen.dev); brak konta, brak logowania, brak pracy projektowej | konto wymagane przed jakąkolwiek pracą projektową (U, tworzenie konta zabronione) | E0 (http-source-check) | raw-evidence/pd-home.* |
| pen.dev dokumentacja | https://docs.pencil.dev/getting-started/installation | 200 | 34 ms / 276 ms / 295 ms | strona E0 ładuje się; deklaruje konto/workspace dla chmury/współdzielenia/hostowanej AI oraz `pen login` lub PEN_CLI_KEY | konto wymagane (U) | E0 (http-source-check) | raw-evidence/pd-docs.* |
| Penpot cloud | https://design.penpot.app/ | 200 | 29 ms / 130 ms / 140 ms | powłoka cloud ładuje się bez konta (HTML, tytuł „Penpot | Full-stack design", brak ściany logowania); brak konta, brak zespołu/projektu/pliku | konto wymagane do tworzenia/edycji (U) | E0 (http-source-check) | raw-evidence/pt-cloud.* |
| Penpot | https://penpot.app/ | 200 | 33 ms / 215 ms / 334 ms | strona startowa ładuje się; brak konta, brak logowania | konto wymagane (U) | E0 (http-source-check) | raw-evidence/pt-home.* |
| Figma | https://figma.com/ | 200 | 39 ms / 568 ms / 648 ms | strona startowa ładuje się (www.figma.com; linki Log in/Sign up; brak CAPTCHA na stronie startowej) | konto + weryfikacja e-mail przed produktem (U, tworzenie konta zabronione) | E0 (http-source-check) | raw-evidence/fg-home.* |
| Sketch | https://www.sketch.com/ | 200 | 31 ms / 329 ms / 488 ms | strona źródłowa ładuje się sieciowo; brak konta, brak logowania, brak instalacji (macOS tylko, brak licencji) | blokada nie sieciowa: macOS Sequoia 15.0+ bez VM, host Linux, brak licencji (U, nie nieudane) | E0 (http-source-check) | raw-evidence/sk-home.* |

**Pierwszy rzeczywisty punkt blokady:** dla OpenPencil jest nim cloud.openpencil.dev/ → HTTP 404 (oficjalna ścieżka przeglądarkowa bez konta nie serwuje edytora — „bez konta" pozostaje deklaracją E0, nie potwierdzona pomiarem własnym). Dla pen.dev, Penpot Cloud i Figma dokumentacja i relacje zewnętrzne wskazują konto jako warunek dalszej pracy. Pomiary HTTP potwierdziły jedynie dostęp do publicznych punktów wejścia. Dla Sketch blokada jest nie sieciowa (wyłącznie macOS, brak licencji).

**Właściwość pomiarów:** czasy to zmierzone czasy odpowiedzi HTTP (nie estymaty), zapisane osobno od czasu użytkownika (n/d). Ścieżki i czasy onboardingu (kliknięcia, minuty) pozostają estymatami z dokumentacji/relacji zewnętrznych (`timeIsEstimate: true`) — nie wykonano własnych kroków onboardingu.

Właścicielowi badań własnych (0 obserwacji, 0 wywiadów) nie zmieniły się: pomiary HTTP uzupełniają opis ścieżek, ale nie stanowią obserwacji onboardingu hands-on.

---

## 4. Mapowanie V3.1 (zachowane, skorygowane)

LayoutHero V3.1 onboarding screens (from `design/master-design-v3.1/index.html` SCREENS array):

| V3.1 Screen | Title | Description | Competitor Equivalent | Steps Reduced |
|-------------|-------|-------------|----------------------|---------------|
| 1 | Welcome | Choose: Start from brief / Blank canvas / Import design | Figma: Setup 6/6 (AI prompt); Penpot: Step 7 (start goal); OpenPencil: Welcome dialog | Combines 3 competitor steps into 1 choice |
| 2 | Workspace setup | Local-first workspace or join team | Sketch: Workspace auto-create (post-verify); Figma: Team invite (setup 3/6); Penpot: Create team (step 8) | No forced account; local-first default |
| 3 | Work preference | Guided / Professional / Developer | Figma: Role (setup 2/6); Penpot: Work type + role (steps 4–5) | 3 modes vs 10+ roles; no categorization forced |
| 4 | First project | Name, platform, starting point | Figma: Plan + first thing (setup 5–6); Penpot: Project + file (steps 10–11) | No plan selection; platform preset included |
| 5 | Connect a model | AI optional; provider or skip | OpenPencil: AI setup in welcome; pen.dev: Settings→Agents; Figma: AI prompt (setup 6) | Explicit "Skip"; not a prerequisite for canvas |
| 6 | Import wizard | Choose file, inspect compatibility | OpenPencil: File→Open .fig; Figma: Import; Penpot: Import | Compatibility preview before commit |

**Uwaga do mapowania**: kolumna „Steps Reduced” opisuje intencję projektu V3.1, nie zmierzony wynik porównawczy. Brak własnych pomiarów V3.1, więc wszystkie redukcje to hipotezy projektowe, nie potwierdzone danymi.

### 4.1 Przewagi V3.1 vs. konkurenty — skorygowane (usunięte niepotwierdzone)

Ninieższa tabela zastępuje poprzednią. Usunięto niepotwierdzone przewagi: „6–10× szybciej” (czas V3.1 to estymata, nie pomiar; porównanie do estymat zewnętrznych, nie do własnych pomiarów) oraz „jedyny z prawdziwym trybem gościa” (OpenPencil browser również nie wymaga konta — własna tabela to odnotowuje).

| Dimension | V3.1 (projekt) | Competitor baseline (rekonstrukcje/relacje zewnętrzne) | Uwaga |
|-----------|----------------|------------------------------------------------------|-------|
| Screens to canvas | 6 (wszystkie optional skips) | Figma: 14 + 3 popups; OpenPencil: 8 kroków (est.) | Intencja projektu, nie zmierzony wynik |
| Account required | Nie (local-first) | pen.dev: Tak; Penpot: Tak; Figma: Tak; Sketch: Tak; OpenPencil: Nie (browser) | OpenPencil oferuje browser bez konta — nie jest to unikalne dla V3.1 |
| AI prerequisite | Opcjonalne przy screenie 5 (jawne Skip) | pen.dev: wymagane dla agent features; OpenPencil: welcome dialog; Figma: setup 6/6 | Intencja projektu |
| Platform lock-in | Brak (web + lokalny) | Sketch: wyłącznie macOS; Figma: brak Linux desktop | V3.1 projektowane web-first |
| Time to first design | ~30s (est.) | Figma: 3–5 min (est. zewn.); pen.dev: 2–3 min (est. zewn.); OpenPencil: ~20s (est. z dokumentacji) | **Nie potwierdzone pomiarem** — porównanie estymat, nie własnych pomiarów; nie twierdzić 6–10× szybciej |
| Cognitive load | Progressive disclosure | Figma: 5 ankiet przed wartością; Penpot: 3 pytania + okluzja | Intencja projektu |

**Wniosek**: nie można potwierdzić twierdzenia „6–10× szybciej” ani „unikalny guest mode” na podstawie zebranych dowodów. Czas V3.1 (~30s) to estymata projektowa, a OpenPencil udostępnia browser bez konta, więc gość nie jest wyjątkiem V3.1.

---

## 5. Switching Friction Observations

| From → To | Data Portability | Mental Model Gap | Key Barrier | Źródło |
|-----------|------------------|------------------|-------------|--------|
| Figma → OpenPencil | .fig open/save; copy-paste layers | Low (Figma-like vocab) | Prototyping gap; plugin ecosystem | Relacje zewnętrzne (XDA, Bauri) |
| Figma → pen.dev | .fig import (limited); .pen export | Medium (agent-first) | Mandatory account; MCP config | Audyt AnchorTerminal, dokumentacja pen.dev |
| Figma → Penpot | .fig import (beta); .penpot export | Medium (boards ≠ frames) | No desktop; memory; board ordering | Przechwycenie Screenrove, posty społeczności |
| Figma → Sketch | .fig import (good); .sketch export | Low (native macOS) | **macOS only**; no Windows/Linux | Dokumentacja Sketch, recenzje G2 |
| Sketch → Figma | .sketch import (good) | Low | Collaboration model shift | Recenzje Capterra/G2 |
| Any → V3.1 | JSON import (spec); SVG; Figma adapter planned | Low (V3.1 uses familiar paradigms) | No account; local-first; AI optional | Hipoteza projektu V3.1, nie potwierdzona |

---

## 6. Kryteria akceptacji C0-04 — stan (bez sztucznego zamykania)

| Criterion | Status | Uwagi |
|-----------|--------|-------|
| Observe 5 direct tool onboarding journeys where accessible | **Nie spełnione** (brak własnej obserwacji) | Brak rąk własnych w środowisku; konto zabronione (Figma, pen.dev, Sketch); brak macOS (Sketch); brak kontenera Docker (Penpot). Ścieżki udokumentowane jako rekonstrukcje z dokumentacji E0 i relacje zewnętrzne E1, nie jako własne obserwacje. |
| Document actual clicks/time/errors | **U — brak pomiaru interakcji użytkownika** | Zmierzono rzeczywiste czasy odpowiedzi HTTP (connect/TTFB/total) na oficjalnych stronach źródłowych, osobno od czasu użytkownika (n/d), oznaczone `timeIsEstimate: false` w `ownHttpMeasurements`. Kliknięć nie wykonano (`httpClicksAssigned: 0`, `httpOnboardingCompleted: false`); brak pomiarów kliknięć i czasu onboardingu własnych; brak zweryfikowanych błędów własnych. |
| 5 interviews or mark unavailable | **U — wywiady niedostępne w tym badaniu** | Przeprowadzono 0 wywiadów (brak kontaktów zewnętrznych). Wszystkie cytowane źródła to relacje zewnętrzne, nie wywiady własne. Niedostępność wywiadów oznaczona jako U. |
| Own V3.1 reference mapping | **Zrealizowane (intencja projektu, nie zmierzony wynik)** | 6 ekranów V3.1 zmapowanych do odpowiedników konkurencyjnych. Redukcje kroków to hipotezy projektowe, nie potwierdzone pomiarem. Usunięto niepotwierdzone przewagi („6–10× szybciej”, „unikalny guest mode”). |
| Free paths without login | **Częściowe (1 z 5 bez konta)** | Tylko OpenPencil browser oferuje ścieżkę bez konta (dokumentacja E0). pen.dev, Penpot, Figma, Sketch wymagają konta. Sketch dodatkowo niedostępne (U, macOS tylko). |
| Document access policy sources | **Zrealizowane** | Każda sekcja narzędzia zawiera Access Policy z klasyfikacją E0/E1/U. |

**Ogólny stan C0-04**: nie zamknięte. Wymaga własnych pomiarów, dostępu do kont (gdźli dozwolone), środowiska macOS dla Sketch oraz przeprowadzenia wywiadów (lub formalnego oznaczenia ich niedostępności) przed uznaniem za spełnione.

---

## 7. Evidence Register

| ID | Tool | Type | Source | Access Date | Level | Note |
|----|------|------|--------|-------------|-------|------|
| OP-E0-ONBOARD | OpenPencil | documentation | openpencil.dev/getting-started, /download, release notes v0.16 | 2026-12-17 | E0 | Rekonstrukcja, nie obserwacja własna |
| OP-E1-BAURI | OpenPencil | external review | suchetanabauri.com/blog/openpencil-review/ | 2026-11-10 | E1 | Recenzja zewnętrzna, nie wywiad |
| OP-E1-XDA | OpenPencil | external review | xda-developers.com/... | 2026-05-04 | E1 | Recenzja zewnętrzna, nie wywiad |
| PD-E0-ONBOARD | pen.dev | documentation | docs.pen.dev/getting-started/*, /core-concepts/* | 2026-12-17 | E0 | Brak testu ręcznego |
| PD-E1-ANCHOR | pen.dev | external audit | anchorterminal.com/tools/pen-dev | 2026-10-01 | E1 | Audyt zewnętrzny, nie wywiad |
| PD-E1-UXMAGIC | pen.dev | external review | uxmagic.ai/blog/pencil-dev-review | 2026-09-25 | E1 | Recenzja zewnętrzna, nie wywiad |
| PT-E0-RELEASE | Penpot | documentation | penpot.app/release-notes/2-20-*, help.penpot.app/mcp/ | 2026-12-17 | E0 | Release notes |
| PT-E1-SCREENROVE | Penpot | external screen capture | screenrove.com/penpot/flows (captured 2026-10-21) | 2026-10-21 | E1 | Przechwycenie zewnętrzne pre-2.20, nie obserwacja własna |
| PT-E1-FNETX | Penpot | external community post | community.penpot.app/t/first-user-experience/10519 | 2026-04-25 | E1 | Post forum, nie wywiad |
| PT-E1-ASTRO | Penpot | external community post | community.penpot.app/t/missing-quickstart-tutorial/4482 | 2024-02-12 | E1 | Post forum, nie wywiad |
| PT-E1-MICHEL | Penpot | external community post | community.penpot.app/t/hi-i-want-to-design.../1466 | 2022-10-25 | E1 | Post forum, nie wywiad |
| FG-E1-UOA | Figma | external teardown | useronboarding.academy/onboarding-teardowns/figma | 2026-11-05 | E1 | Teardown zewnętrzny, nie wywiad |
| FG-E1-YANG | Figma | external first-use account | timothyyang.dev/methods/design-critiques/figma | 2026-11-18 | E1 | Relacja pierwszej osoby innej osoby, nie wywiad badacza |
| SK-E0-DOCS | Sketch | documentation | sketch.com/docs/getting-started/setting-up-sketch | 2026-12-17 | E0 | Ścieżka niedostępna (U, macOS tylko) |
| SK-E1-EMILY | Sketch | external case study | emily.vc/sketch (case study 2021-22) | 2022 | E1 | Case study zewnętrzne, nie wywiad |
| SK-E1-CAPTERRA | Sketch | external review | capterra.com/p/171364/Sketch/reviews/ | 2026-11-03 | E1 | Recenzja zewnętrzna |
| SK-E1-G2 | Sketch | external review | g2.com/products/sketch/reviews | 2026 | E1 | Recenzja zewnętrzna |
| SK-E1-X | Sketch | external social post | unnudged.com/catalog/sketch (X posts) | 2026-06-23 | E1 | Post z mediów społecznościowych |
| OP-E0-HTTP-CLOUD | OpenPencil | http-source-check | https://cloud.openpencil.dev/ | 2026-12-17 | E0 | HTTP 404 — pierwszy blokad ścieżki przeglądarkowej bez konta |
| OP-E0-HTTP-APP | OpenPencil | http-source-check | https://app.openpencil.dev/ | 2026-12-17 | E0 | HTTP 200 powłoka SPA (przestarzała per docs E0) |
| OP-E0-HTTP-DOCS | OpenPencil | http-source-check | https://openpencil.dev/getting-started | 2026-12-17 | E0 | HTTP 200 dokumentacja Getting Started |
| PD-E0-HTTP-HOME | pen.dev | http-source-check | https://pen.dev/ | 2026-12-17 | E0 | HTTP 200 strona startowa (przekierowanie na www.pen.dev) |
| PD-E0-HTTP-DOCS | pen.dev | http-source-check | https://docs.pencil.dev/getting-started/installation | 2026-12-17 | E0 | HTTP 200 dokumentacja instalacji |
| PT-E0-HTTP-CLOUD | Penpot | http-source-check | https://design.penpot.app/ | 2026-12-17 | E0 | HTTP 200 powłoka cloud bez ściany logowania w HTML |
| PT-E0-HTTP-HOME | Penpot | http-source-check | https://penpot.app/ | 2026-12-17 | E0 | HTTP 200 strona startowa Penpot |
| FG-E0-HTTP-HOME | Figma | http-source-check | https://figma.com/ | 2026-12-17 | E0 | HTTP 200 strona startowa Figma (linki Log in/Sign up) |
| SK-E0-HTTP-HOME | Sketch | http-source-check | https://www.sketch.com/ | 2026-12-17 | E0 | HTTP 200 strona źródłowa (U: macOS Sequoia 15.0+, brak licencji) |

---

## 8. Raw Evidence Files

W zapisach nagłówków zamaskowano wartości ciasteczek. Raport zachowuje statusy HTTP i zmierzone czasy.

- `docs/competitive/evidence/C0-04/onboarding-notes.md` — ten raport
- `docs/competitive/evidence/C0-04/openpencil-onboarding.json` — strukturyzowane dane (estymaty, relacje zewnętrzne, 0 wywiadów)
- `docs/competitive/evidence/C0-04/pen-dev-onboarding.json` — strukturyzowane dane (dokumentacja tylko, 0 wywiadów)
- `docs/competitive/evidence/C0-04/penpot-onboarding.json` — strukturyzowane dane (przechwycenie zewnętrzne, 0 wywiadów)
- `docs/competitive/evidence/C0-04/figma-onboarding.json` — strukturyzowane dane (teardown zewnętrzny, 0 wywiadów)
- `docs/competitive/evidence/C0-04/sketch-onboarding.json` — strukturyzowane dane (niedostępne-U, 0 wywiadów)
- `docs/competitive/evidence/C0-04/raw-evidence/op-cloud.{headers,body.html}` — OpenPencil cloud.openpencil.dev/ (HTTP 404, pierwszy blokad)
- `docs/competitive/evidence/C0-04/raw-evidence/op-app.{headers,body.html}` — OpenPencil app.openpencil.dev/ (HTTP 200 powłoka SPA, przestarzała per docs)
- `docs/competitive/evidence/C0-04/raw-evidence/op-docs.{headers,body.html}` — OpenPencil getting-started (HTTP 200, dokumentacja E0)
- `docs/competitive/evidence/C0-04/raw-evidence/pd-home.{headers,body.html}` — pen.dev/ (HTTP 200, przekierowanie na www.pen.dev)
- `docs/competitive/evidence/C0-04/raw-evidence/pd-docs.{headers,body.html}` — docs.pencil.dev/getting-started/installation (HTTP 200)
- `docs/competitive/evidence/C0-04/raw-evidence/pt-cloud.{headers,body.html}` — Penpot design.penpot.app/ (HTTP 200, powłoka bez ściany logowania w HTML)
- `docs/competitive/evidence/C0-04/raw-evidence/pt-home.{headers,body.html}` — Penpot penpot.app/ (HTTP 200)
- `docs/competitive/evidence/C0-04/raw-evidence/fg-home.{headers,body.html}` — Figma figma.com/ (HTTP 200, www.figma.com)
- `docs/competitive/evidence/C0-04/raw-evidence/sk-home.{headers,body.html}` — Sketch www.sketch.com/ (HTTP 200, U: macOS/licencja)

---

## 9. Spójność plików (weryfikacja)

Wszystkie 5 plików JSON i raport `onboarding-notes.md` są spójne co do:
- Liczby przeprowadzonych wywiadów: **0** we wszystkich plikach
- Klasyfikacji źródeł zewnętrznych jako `external-report` / `evidenceType: "external-report"`, nie jako wywiady
- Oznaczenia czasu/kliknięć jako estymat (`timeIsEstimate: true`) dla onboardingu; pomiary HTTP w `ownHttpMeasurements` mają `timeIsEstimate: false` (zmierzone czasy odpowiedzi, osobno od czasu użytkownika)
- `httpClicksAssigned: 0` i `httpOnboardingCompleted: false` we wszystkich plikach (żadnych kliknięć nie wykonano; HTTP ≠ kliknięcie ≠ ukończony onboarding)
- Stanu Sketch jako `unavailable-U`
- Usunięcia niepotwierdzonych przewagi V3.1 („6–10× szybciej”, „unikalny guest mode”)
- Zachowania mapowania V3.1 (6 ekranów) z poprawioną uwagą, że redukcje to hipotezy projektowe
- Rozróżnienia klasy dowodu: E0 (strona dostawcy/http-source-check) oddzielone od E1 (relacje zewnętrzne) i od niedostępnych danych (U); pomiary HTTP to E0, nie E1 (brak realnej akcji na produkcie)

Żadnych zmian w pozostałych katalogach, trackerze, commitach, PR ani subagentach. Raport po polsku.

Status obserwacji własnych i wywiadów w każdym z pięciu JSON to `unavailable-U`. Istniejące statusy dostępności stron i próbki HTTP opisują wyłącznie warstwę sieciową E0.
