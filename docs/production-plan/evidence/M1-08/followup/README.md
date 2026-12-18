# M1-08 / follow-up — weryfikacja M1-08.01 i M1-08.02 w prawdziwej trasie produktu

Osobny dowód dla M1-08.01 i M1-08.02 sprawdzony w zwykłej trasie Chromium (`/projects` → `/projects/new` → `/p/:id/plan` → `/p/:id/design/overview`) na gałęzi `fix/recovery-ci` bazującej na `464ad4b`. Nie zmienia oryginalnego [M1-08 README](../README.md) ani dowodu phase 3. M1-12 i K11 pozostają otwarte.

## Przyczyna i poprawka

- `CanvasViewport` już wystawiał `data-selection-id`, ale wiersz `LayerTree` miał tylko `id` z prefiksem `${baseId}-${row.id}`, a `InspectorPanel` nie wystawiał ID zaznaczenia. Wymaganie „wszystkie trzy miejsca wskazują ten sam ID” nie było więc w pełni weryfikowalne w DOM.
- `apps/web/src/canvas/LayerTree.tsx`: każdy `treeitem` ma `data-node-id={row.id}`.
- `apps/web/src/canvas/InspectorPanel.tsx`: pojedyncze zaznaczenie ma `data-selection-id` i `data-selection-ids`; brak zaznaczenia i wielokrotne zaznaczenie wystawiają `data-selection-ids` (ID oddzielone spacjami, puste dla braku zaznaczenia).
- Bez zmian w zachowaniu marquee, Shift, Fit selection, blokady i izolacji stron. Te mechanizmy były już w `CanvasViewport`/`selection` i zostały sprawdzone w Chromium, a nie duplikowane.
- `apps/web/src/canvas/canvas.test.tsx`: asercje zgodności ID drzewo/płótno/inspektor oraz dla pustego i wielokrotnego zaznaczenia.

## Uruchomienie

```sh
pnpm --filter web run build
node docs/production-plan/evidence/M1-08/followup/walkthrough.mjs
```

Skrypt serwuje `apps/web/dist` lokalnie (`127.0.0.1`, losowy port), używa świeżego tymczasowego profilu Chromium i usuwa go po przebiegu, a następnie zapisuje [report.json](report.json) i [screenshots/](screenshots/). Chromium `160.0.8195.19`, widok 1440×900, brak konta, żądań zewnętrznych, płatnych usług i wywołań AI. Przebieg wykonano przed lokalnym commitem z poprawką w drzewie roboczym na bazie `464ad4b` (`worktreeNote` w raporcie).

## Wyniki 6 punktów

| # | Punkt | Wynik | Przebieg i dowód |
|---|---|---|---|
| 1 | M1-08.01: klawiatura przy 25% | passed | `Fit page` i prawdziwe `Ctrl+wheel` → `Zoom 25%`. W `LayerTree`: Home → ArrowDown ×3 → Enter wybiera zagnieżdżony `Workspace Title, text` (level 3, ID `b0ebd064-a43c-4656-8502-cf7b56a95ee2`). Wiersz drzewa ma `data-node-id` równe `aria-activedescendant` i `aria-selected="true"`; płótno `[data-selection-id]` i Inspector `[data-selection-id]` mają to samo ID. Pole zaznaczenia 309,23×7 px w kadrze. [01-nested-selection-25.png](screenshots/01-nested-selection-25.png) |
| 2 | M1-08.01: klawiatura przy 400% | passed | `Fit selection` → `Ctrl+wheel` → `Zoom 400%` (kamera `280.0,77.0,4.000`). Przy 400% klawiatura: ArrowUp → Enter wybiera `MRR Card, frame` (level 3, ID `90602327-333c-4213-827a-10231250af60`), a ArrowDown → Enter wybiera `MRR Value, text` (level 4, ID `88a38f03-624d-46f2-87c0-59ad03595bcc`). Dla obu wyborów Layers, canvas i Inspector wskazują to samo ID, a kamera się nie przesunęła. [02-nested-selection-400.png](screenshots/02-nested-selection-400.png) |
| 3 | M1-08.02: marquee, Shift dodaj/odejmij | passed | Dwa prostokąty utworzone przez `Prostokąt (R)` + Enter (rew. 1→3, granice `1432,0,120,80` i `1576,0,120,80`). Marquee od pustego obszaru zaznacza oba (`Selected 2 layers.`, Inspector `2 warstw zaznaczonych.`). Zwykły klik `Prostokąt 1`, Shift+klik `Prostokąt 2` dodaje drugi (2 warstwy), Shift+klik `Prostokąt 1` usuwa pierwszy (tylko `Prostokąt 2`, ID `14b4d92a-30a3-4820-821b-cc5e1c02af51`). Na każdym kroku Layers `data-node-id`, canvas `[data-selection-id]` i Inspector `data-selection-ids` są zgodne. [03-marquee-two-selected.png](screenshots/03-marquee-two-selected.png), [05-shift-add.png](screenshots/05-shift-add.png) |
| 4 | M1-08.02: Fit selection | passed | Dla dwóch zaznaczonych prostokątów `Fit selection` zmienia kamerę z `Zoom 33%` (`-71.7,-278.0,0.335`) na `Zoom 215%` (`1420.8,-25.1,2.152`). Oba pola 258,17×172,11 px mieszczą się w widoku 616×280 px; marginesy lewy/górny/prawy/dolny to 25 / 54,94 / 23,02 / 52,95 px. Zaznaczone ID bez zmian w Layers, canvas i Inspector. [04-fit-selection.png](screenshots/04-fit-selection.png) |
| 5 | M1-08.02: zablokowany element podczas przeciągania | passed | Blokada `Prostokąt 1` przez `Zablokowana`: rew. 3→4, pole disabled, wiersz `Prostokąt 1, rect, locked`, pole zaznaczenia nieinteraktywne. Prawdziwe przeciągnięcie o +18/+10 px: rew. pozostaje 4, zaznaczenie wyczyszczone (`Selection cleared.`, 0 pól, Inspector `Brak zaznaczenia.`), więc element się nie przesunął. Po `Cofnij` (rew. 4→5) granice nadal `1432,0,120,80` (przed blokadą i po cofnięciu identyczne). [06-locked-drag.png](screenshots/06-locked-drag.png) |
| 6 | M1-08.02: izolacja aktywnej strony | passed | Na overview wybrano klawiaturą `Workspace Title` (ID `b0ebd064-a43c-4656-8502-cf7b56a95ee2`). `Nowa strona` tworzy stronę `Page 1` (`/design/<uuid>`): Layers pokazuje tylko `No layers on this page.` (0 ról `tree`), Inspector `Brak zaznaczenia.`, brak pól zaznaczenia. Na stronie 2 utworzono `Frame 1` (ID `66383e3b-d0de-4944-8230-4485ded5067b`), spoza 13 ID overview. Po powrocie zakładką `Strona Overview Dashboard` (kanoniczny URL `/design/<overviewPageId>`) overview ma swoje 13 ID, `Frame 1` jest nieobecny, zaznaczenie puste. Po ponownym wejściu na `Page 1` jest tylko `Frame 1`, węzły overview są nieobecne, zaznaczenie puste. [07-page2-empty.png](screenshots/07-page2-empty.png), [08-page2-frame.png](screenshots/08-page2-frame.png), [09-back-overview.png](screenshots/09-back-overview.png) |

## Walidacja lokalna

- `pnpm --filter web exec vitest run src/canvas/canvas.test.tsx` — 40/40 PASS (z istniejącymi ostrzeżeniami React `act(...)` i `HTMLCanvasElement.getContext()` w jsdom).
- `pnpm --filter web run lint` (`tsc --noEmit -p tsconfig.app.json`) — PASS.
- `pnpm --filter web run build` — PASS z istniejącym ostrzeżeniem o chunku >500 kB.
- `node docs/production-plan/evidence/M1-08/followup/walkthrough.mjs` — PASS, 6/6 punktów, 0 błędów konsoli/strony, 0 nieudanych URL, 0 żądań zewnętrznych, 0 braków serwera statycznego.

## Zakres i pliki

- Nowy dowód: [walkthrough.mjs](walkthrough.mjs), [report.json](report.json), [screenshots/](screenshots/) (9 screenshotów).
- Poprawka i testy: `apps/web/src/canvas/LayerTree.tsx`, `apps/web/src/canvas/InspectorPanel.tsx`, `apps/web/src/canvas/canvas.test.tsx`.
- W `docs/production-plan/evidence/M1-12/phase3-followup/README.md` usunięto tylko pojedynczą spację na końcu wiersza 30; reszta dowodu phase 3 i oryginalny [M1-08 README](../README.md) pozostały bez zmian.
- Dwa wcześniej zmodyfikowane pliki parity (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`) pozostały nietknięte i nie są częścią commita.
- Brak push/merge/publish; M1-12 i K11 pozostają otwarte.
