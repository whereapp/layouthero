# Luki po M1-05 — Cloud Studio shell (apps/web/src)

## Zakres M1-05 (docs/production-plan/M1-EXECUTION-HANDOFF.md:18)

Oryginalna powłoka V3.1 i baza biblioteki UI: motyw, nagłówek projektu, pięć etapów, pasek narzędzi, warstwy, inspektor, kontekstowa AI ukryta do wdrożenia; bez nawigacji atrap. Układy 1440/1280/768/390, ścieżka klawiatury (focus i panel), testy stanów.

## Zrobione

- Powłoka i nawigacja: Shell, Header, Sidebar i Drawer prowadzą do rzeczywistych tras, a nagłówek zachowuje identyfikator projektu podczas zmiany etapu.
- Motyw: ThemeToggle (jasny/ciemny, focus widoczny, aria-pressed).
- Pięć etapów: Plan, Explore, Design, Review, Deliver — działająca nawigacja, stan aktywny (aria-current), link Design → /overview.
- Dostępność klawiatury: Esc zamyka panel i przywraca fokus, Tab ograniczony do zawartości panelu — potwierdzone testami.
- Responsywność: 1440/1280/768/390 — produkcyjny web build zweryfikowany w Chromium.

## Usunięte atrapowe działania (brak nawigacji atrap)

- Plan: "Edit brief", "View inventory", "Open matrix" — odsyłacze do tego samego ekranu usunięte; karty zachowane jako czysty opis.
- Explore: trzy przyciski "Select direction" usunięte.
- Review: "Run audit", "View findings", "Review proposals" usunięte.
- Deliver: "Inspect node", "Export artifact", "View diagnostics" usunięte.
- Projects: "Import a design" (odsyłacz do tego samego ekranu) usunięte; "Create project" → /projects/new oraz "Open project" zachowane jako prawdziwa nawigacja.
- Design: pasek narzędzi (Select, Frame, Shape, Text, Hand) zachowany, ale przyciski `disabled` — niedostępne, dopóki canvas nie będzie wdrożony (M1-08). Usunięto odsyłacz „Create frame” prowadzący do tego samego ekranu.
- Ustawienia: Configure/Manage (Connections) oraz Change theme/Change density/Reset preferences (Preferences) — `disabled`, bez udawania działania.
- New project: "Create project" — `disabled` (tworzenie projektów to M1-07); "Cancel" wraca do /projects.

## Pozostałe luki (kolejne etapy, nie M1-05)

Poniższe nie są wdrożone i nie udają działania. Powłoka to prototyp, nie produkt:

- Tworzenie projektu i trwałe ustawienia: M1-07 (formularz "New project" wyświetla się, ale "Create project" jest wyłączony).
- Lokalne checkpointy, zapis/powrót, konflikt dwóch kart: M1-06.
- Płótno, ramki, zaznaczenie i edycja warstw/właściwości: M1-08 i M1-09. Powłoka M1-05 zawiera puste stany paneli Layers i Inspector oraz mobilne otwieranie paneli.
- Audyt, wykrywanie, eksport artefaktów, diagnostyka: Review i Deliver działają wyłącznie jako opisy sekcji (M4-02/M4-03).
- Kontekstowa AI: ukryta, nie wdrożona.

## Testy

apps/web/src/App.test.tsx: brak fałszywej nawigacji w kartach Plan/Explore/Review/Deliver, przyciski paska narzędzi i ustawień wyłączone, prawdziwa nawigacja Projects, wyłączone przesyłanie formularza nowego projektu, pięć focusowalnych linków etapów z aria-current.
