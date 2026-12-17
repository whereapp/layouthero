# M1-10 — Historia, polecenia i skróty

Cofanie i ponawianie idą przez `DocumentStore.undo` / `redo` jako nowe rewizje dokumentu. Przywrócenie starszego punktu dostępnego w stosie sesji idzie przez `DocumentStore.restore`: jedna nowa rewizja, dotychczasowa historia zostaje, a jedno cofnięcie wraca do dokumentu sprzed przywrócenia. Trasa projektu (`ProjectDesign`) sprawdza oczekiwaną rewizję i trwający konflikt IndexedDB, potem zapisuje wynik. Wyszukiwarka poleceń uruchamia tylko komendy, które edytor naprawdę wykonuje. Skróty z modyfikatorem nie działają w polach tekstowych ani w trakcie IME. Po zamknięciu palety fokus wraca do elementu, który ją otworzył.

## Weryfikacja

- Testy jednostkowe i trasy projektu: `apps/web/src/editor/editor.test.tsx`
  - wyszukiwanie po etykiecie i skrócie, brak wyniku, niedostępne pióro
  - konflikt skrótu, gdy dwa dostępne polecenia mają ten sam skrót
  - plan przywrócenia dowolnego punktu dostępnego w stosie sesji, nie tylko najnowszego
  - undo/redo jako rewizje 3, 4 i 5 oraz odczyt tej rewizji z IndexedDB
  - nazwany punkt, porównanie liczby węzłów, przywrócenie jako nowa rewizja i cofnięcie tego przywrócenia
  - starszy nazwany punkt po kilku edycjach wraca jako jedna rewizja; historia zostaje, a jedno cofnięcie przywraca późniejsze edycje
  - trwający konflikt IndexedDB blokuje przywrócenie i zostawia lokalny dokument
  - po ponownym otwarciu komunikat, że historia sprzed tej sesji jest niedostępna
  - paleta z klawiatury, przywrócenie fokusu, powiększenie, alias Ctrl+Y
  - izolacja pola tekstowego i zdarzenia IME
  - konflikt dwóch kart bez porzucenia lokalnej ramki
- Przebieg w Chromium: [browser-smoke.mjs](browser-smoke.mjs), raport [chromium-smoke-report.json](chromium-smoke-report.json), zrzut [chromium-design.png](chromium-design.png).

## Odtworzenie

```sh
pnpm --filter web test
pnpm --filter web run build
node docs/production-plan/evidence/M1-10/browser-smoke.mjs
```

## Luki

- Stos undo/redo żyje w pamięci `DocumentStore`. Po ponownym otwarciu zostaje ostatnia zapisana rewizja i komunikat, że historia sprzed tej sesji jest niedostępna. M1-10 nie utrwala stosu.
- Nazwa punktu jest metadaną sesji w UI. Nie wchodzi do dokumentu ani do rekordu IndexedDB.
- Porównanie rewizji podaje numer, etykietę i liczbę węzłów. Nie jest to wizualny diff.
- Pióro i ogólne narzędzie Shape pozostają niedostępne.
