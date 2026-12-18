# M1-12 / phase 3 follow-up — naprawa układu panelu Library i przycisku `Wstaw instancję`

Osobny dowód dla regresji układu M1-05 znalezionej w [phase 3](../phase3/README.md): przy 1440 px panel Library miał 170 px, przycinał zawartość, a Canvas przechwytywał wskaźnik na przycisku `Wstaw instancję` (działała tylko klawiatura). Ten follow-up nie zmienia plików phase 3; zapisuje nowy przebieg i naprawę osobno. Nie zamyka M1-12 ani K11.

Przebieg uruchomiono na `fix/recovery-ci` na bazie `6b7dc0b` (poprawka w drzewie roboczym przed lokalnym commitem), w Chromium `160.0.8195.19` na świeżym, tymczasowym profilu, z widokiem 1440×900 i 390×844. Profil został usunięty po przebiegu. Brak konta, żądań zewnętrznych, płatnych usług i wywołań AI.

## Uruchomienie

Z korzenia repozytorium, po zbudowaniu WASM i webu (jak w [M1-12 README](../README.md)):

```sh
pnpm --filter web run build
node docs/production-plan/evidence/M1-12/phase3-followup/walkthrough.mjs
```

Skrypt serwuje `apps/web/dist` lokalnie na `127.0.0.1` z losowym portem, tworzy świeży `user-data-dir` i usuwa go po przebiegu, a także zapisuje [report.json](report.json) oraz screenshoty w [screenshots/](screenshots/).

## Przyczyna i poprawka

- Regresja: `.lh-design-workspace` używał zaszytych na sztywno kolumn `170px` i `190px` zamiast istniejących tokenów design systemu `--desktop-layers` (`210px`) i `--desktop-inspector` (`292px`). Wiersze biblioteki (`flex: 1 1 auto` bez zawijania) nie mieściły się w panelu, a przycisk `Wstaw instancję` wychodził poza prawą krawędź panelu w kolumnę Canvas. Canvas, jako późniejszy element siatki, przechwytywał kliknięcie.
- `apps/web/src/index.css`: `.lh-design-workspace` używa `minmax(0, var(--desktop-layers)) minmax(0, 1fr) minmax(0, var(--desktop-inspector))`; `.lh-design-panel` ma `min-width: 0`. Breakpoint `max-width: 1024px` nadal ukrywa panele boczne i przełącza je na istniejące szuflady (`Drawer`) z przyciskami `Layers`/`Library`/`Inspector`.
- `apps/web/src/canvas/canvas.css`: `.lh-library`, `.lh-library-section`, `.lh-library-list` i `.lh-library-token-item` mają `min-width: 0`; wiersz biblioteki zawija treść i metadane (`flex-wrap: wrap`, `overflow-wrap: break-word`), a wiersz z przyciskiem akcji zawija przycisk na kolejną linię, gdy brak miejsca. Filtry komponentów układają się responsywnie (`repeat(auto-fit, minmax(min(100%, 150px), 1fr))`).
- Brak zmian w komponentach React, fokusie, klawiaturze i zachowaniu szuflad; poprawka jest wyłącznie w CSS.

## Wyniki 4 punktów

| # | Punkt | Wynik | Rzeczywisty przebieg i dowód |
|---|---|---|---|
| 1 | 1440 px: układ i prawdziwy klik `Wstaw instancję` | passed | Panel Library ma 210 px (token `--desktop-layers`), `scrollWidth == clientWidth == 208`, przycisk w granicach panelu (`x=265..400`, panel `248..458`), `elementFromPoint` w środku przycisku zwraca `BUTTON`. `locator.click()` bez `force` i bez skróconego timeoutu trwał 127 ms; komunikat `Wstawiono instancję komponentu 'Karta komponentu'.`, rewizja 4→5, w Layers `Karta komponentu Instance, instance`. [01-desktop-1440-before-click.png](screenshots/01-desktop-1440-before-click.png), [02-desktop-1440-after-click.png](screenshots/02-desktop-1440-after-click.png), [03-desktop-1440-layers-instance.png](screenshots/03-desktop-1440-layers-instance.png) |
| 2 | 1440 px: klawiatura | passed | Fokus na `Wstaw instancję` i Enter wstawia drugą instancję (rew. 5→6, 2 wiersze instancji w Layers). Fokus i klawiatura działają bez zmian. | 
| 3 | 390 px: szuflada Library i prawdziwy dotyk | passed | Panel boczny ukryty przez istniejący breakpoint 1024 px; `Library` otwiera szufladę `dialog`. Treść szuflady bez poziomego przewijania (`scrollWidth == clientWidth == 303`), przycisk w granicach treści, środek przycisku trafia w `BUTTON`. `page.touchscreen.tap()` w środek przycisku trwał 83 ms; komunikat `Wstawiono instancję komponentu 'Karta komponentu'.`, rewizja 6→7. [04-narrow-390-before-tap.png](screenshots/04-narrow-390-before-tap.png), [05-narrow-390-after-tap.png](screenshots/05-narrow-390-after-tap.png) |
| 4 | 390 px: wstawienie w Layers i powrót fokusu | passed | Escape zamyka szufladę Library i przywraca fokus na przycisk `Library`. Szuflada Layers pokazuje `Frame 1` i 3 wiersze `Karta komponentu Instance, instance`; Escape przywraca fokus na przycisk `Layers`. [06-narrow-390-layers-instance.png](screenshots/06-narrow-390-layers-instance.png) |

Before/after na tej samej trasie produktu (`/projects` → nowy projekt → `/plan` → `/design/overview`): przed poprawką panel miał 170 px, `scrollWidth 267 > clientWidth 168`, przycisk `x=426.7..516` wychodził poza panel `right=418` w Canvas `x=443`, a `elementFromPoint` zwracał `SECTION.lh-design-canvas`; `locator.click()` kończył się timeoutem. Po poprawce wszystkie 4 punkty powyżej przechodzą bez `force` i bez skracania timeoutów.

## Walidacja lokalna

- `pnpm --filter web run lint` (`tsc --noEmit -p tsconfig.app.json`) — PASS.
- `pnpm --filter web run build` — PASS z istniejącym ostrzeżeniem o chunku powyżej 500 kB.
- `pnpm --filter web exec vitest run src/canvas/components.test.tsx src/App.test.tsx src/canvas/canvas.test.tsx` — 3 pliki, 84/84 testy PASS; istniejące ostrzeżenia React `act(...)` i `HTMLCanvasElement.getContext()` w jsdom, bez błędów.
- `node docs/production-plan/evidence/M1-12/phase3-followup/walkthrough.mjs` — PASS, 4/4 punkty, 0 błędów konsoli/strony, 0 nieudanych URL, 0 żądań zewnętrznych, 0 braków serwera statycznego.

## Zakres i pliki

- [walkthrough.mjs](walkthrough.mjs) — skrypt Playwright (1440 px i 390 px, prawdziwy klik, dotyk, fokus, wstawienie).
- [report.json](report.json) — pełny raport z wymiarami, rewizjami, komunikatami i listą `checks`.
- [screenshots/](screenshots/) — 6 screenshotów z prawdziwego Chromium.
- Poprawka: `apps/web/src/index.css`, `apps/web/src/canvas/canvas.css`.
- Baseline [phase 3](../phase3/README.md) pozostał nietknięty.
- Dwa wcześniej zmodyfikowane pliki parity (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`) pozostały nietknięte i nie są częścią commita.
- Brak nowych funkcji M2, brak zamykania M1-12/K11, brak push/merge/publikacji.
