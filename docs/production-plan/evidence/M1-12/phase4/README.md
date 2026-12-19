# M1-12 / phase 4 — tworzenie, zmiana nazwy i przełączanie stron w Chromium

Lokalny test Playwright na zwykłych trasach LayoutHero dla pierwszej luki wskazanej w [phase 3](../phase3/README.md): brak UI do utworzenia strony, zmiany jej nazwy i przełączania stron. Uruchomiony na `fix/recovery-ci` na bazie `9fcd7ef` (zmiany w drzewie roboczym), na świeżym, tymczasowym profilu Chromium (`160.0.8195.19`, widok 1440×900). Nie zamyka M1-12 ani K11; to lokalny dowód zachowania edytora, nie wynik CI ani kohorty.

## Uruchomienie

Z korzenia repozytorium, po zbudowaniu WASM i webu (jak w [M1-12 README](../README.md)):

```sh
pnpm --filter web run build
node docs/production-plan/evidence/M1-12/phase4/walkthrough.mjs
```

Skrypt serwuje `apps/web/dist` lokalnie na `127.0.0.1` z losowym portem, tworzy świeży `user-data-dir` i usuwa go po przebiegu, a także zapisuje [report.json](report.json) oraz screenshoty w [screenshots/](screenshots/). `ok: true` znaczy, że wszystkie 8 punktów przeszło, nie było błędów sieci stron ani żądań zewnętrznych.

## Wyniki 8 punktów

| # | Punkt | Wynik | Rzeczywisty przebieg i dowód |
|---|---|---|---|
| 1 | Domyślna strona na `/design/overview` | passed | Deep link otwiera `Page 1` (rew. 1); pasek `Strony projektu` pokazuje aktywną zakładkę `Strona Page 1` oraz przyciski `Zmień nazwę` i `Nowa strona`. [01-overview-page-bar.png](screenshots/01-overview-page-bar.png) |
| 2 | Utworzenie strony | passed | `Nowa strona` dodaje `Page 2` z osobnym, stabilnym ID w URL (`/p/:projectId/design/:page2Id`), rew. 2; nowa strona jest aktywna. [02-page-created.png](screenshots/02-page-created.png) |
| 3 | Walidacja i zmiana nazwy | passed | Pusta nazwa pokazuje `Nazwa strony nie może być pusta.` i nie zmienia rewizji (2). `Landing` zapisuje się jako nazwa strony (rew. 3), ID strony i URL bez zmian. [03-page-renamed.png](screenshots/03-page-renamed.png) |
| 4 | Rysowanie na drugiej stronie | passed | `Frame (F)` + Enter na `Landing` tworzy `Frame 1` (rew. 4) widoczny w Layers i na płótnie (`Renderer ready.`). [04-second-page-frame.png](screenshots/04-second-page-frame.png) |
| 5 | Przełączanie stron | passed | Przejście na `Page 1` zmienia URL na `/design/:page1Id` i nie pokazuje `Frame 1`; powrót na `Landing` wraca na `/design/:page2Id` i pokazuje `Frame 1`. [05-page-1-switched.png](screenshots/05-page-1-switched.png), [06-landing-switched-back.png](screenshots/06-landing-switched-back.png) |
| 6 | Zapis, przeładowanie i deep link | passed | Po `Zapisano lokalnie` (rew. 4) reload zostaje na `Landing` z `Frame 1`. Wejście na `/design/overview` otwiera `Page 1` bez `Frame 1`; `Landing` nadal jest na liście i po kliknięciu pokazuje `Frame 1`. [07-reopened-overview.png](screenshots/07-reopened-overview.png), [08-reopened-landing.png](screenshots/08-reopened-landing.png) |
| 7 | Undo/redo po ponownym otwarciu | passed | `Cofnij` usuwa ramkę (aktywna `Landing`), kolejne `Cofnij` wraca do nazwy `Page 2` (URL nadal `/design/:page2Id`); `Ponów` przywraca `Landing`, kolejne `Ponów` przywraca `Frame 1`. [09-undo-rename.png](screenshots/09-undo-rename.png), [10-redo-rename.png](screenshots/10-redo-rename.png), [11-redo-frame.png](screenshots/11-redo-frame.png) |
| 8 | Undo utworzenia aktywnej strony | passed | Cofnięcie utworzenia strony usuwa `Page 2`; trasa `/design/:page2Id` przekierowuje na `/design/overview`, aktywna jest `Page 1` (rew. 11). `Ponów` przywraca stronę na liście, a trasa pozostaje na `overview`. [12-undo-create-page-redirect.png](screenshots/12-undo-create-page-redirect.png) |

## Co zostało zmienione

- Kanoniczna warstwa komend w `packages/core/src/commands.ts`: operacje `CreatePage` i `RenamePage` z walidacją przyciętej, niepustej nazwy (maks. 80 znaków), odrzucaniem duplikatów/usuniętych ID, atomowym rollbackiem, podglądem diff (tylko ID/nazwa strony), undo/redo i historią. `CreateNode` przyjmuje opcjonalne `page_id` dla węzłów korzeniowych; brak strony zwraca `NODE_NOT_FOUND`, a brak `page_id` zachowuje dotychczasowe `pages[0]`.
- Web: `apps/web/src/canvas/pageCommand.ts` buduje batch'e `create-page:<id>` i `rename-page:<pageId>:<revision>`; `PageBar` w `ProjectDesign.tsx` obsługuje tworzenie, zmianę nazwy (inline, `Zapisz nazwę`/`Anuluj`/Escape, błąd `role="alert"`) i przełączanie stron; `Design.tsx` i `frameCommand.ts` przekazują `page_id` aktywnej strony. Historia pokazuje etykiety `Nowa strona` i `Zmiana nazwy strony`.
- `CanvasViewport.tsx` przekazuje rendererowi pochodny dokument z jedną aktywną stroną, ale kanoniczny dokument pozostaje nietknięty, a sprawdzenie nieaktualności `wire` nadal porównuje pełny dokument.
- Testy: `packages/core/src/commands.test.ts`, `apps/web/src/canvas/pageCommand.test.ts`, `apps/web/src/canvas/canvas.test.tsx`, `apps/web/src/editor/editor.test.tsx` (w tym zapis/reload, replay dziennika z `create-page:`, `create-frame:`, `rename-page:` i deep link `/design/overview`).

## Ograniczenia między silnikami

- Rust `lh-commands` nie ma operacji `CreatePage`/`RenamePage`; edytor korzysta z kanonicznej warstwy TS. Nie ma tu pełnej zgodności komend Rust/TS dla stron.
- Rust `render_document`/`project_shapes` maluje korzenie ze wszystkich stron przekazanego dokumentu (test `render_complex_fixture_two_pages`). Dlatego web przekazuje do renderera pochodny widok tylko aktywnej strony. CLI `lh-cli render` bez `--page` nadal rysuje wszystkie strony; jawne `--page ID` waliduje cały dokument i przekazuje pochodny widok jednej strony do istniejącej ścieżki projekcji ([dowód](../../../../native-engine/evidence/cli-page-selection.md)).
- `packages/proposal` w izolowanym `applyOperationToDoc` nadal nie obsługuje `CreatePage`/`RenamePage` (zwraca `Unsupported operation kind`). UI edytora nie tworzy takich propozycji; ewentualne propozycje stron wymagają osobnej implementacji.

## Walidacja lokalna

- `pnpm run typecheck` — PASS.
- `pnpm --filter @layouthero/core test` — 122/122 PASS.
- `pnpm --filter web test` — 224/224 PASS (16 plików); istniejące ostrzeżenia React `act(...)` w testach edytora/canvasu, bez błędów.
- `pnpm --filter web run build` — PASS z istniejącym ostrzeżeniem o chunku >500 kB.
- `cargo check --locked --workspace`, `cargo clippy --locked --workspace --all-targets`, `cargo test --locked --workspace --all-targets`, `cargo build --locked --workspace --release` — PASS z istniejącymi ostrzeżeniami (m.in. nieużywane zależności w `lh-bench`/`lh-gpu`).
- `node docs/production-plan/evidence/M1-12/phase4/walkthrough.mjs` — PASS, 8/8 punktów, Chromium `160.0.8195.19`, 0 błędów sieci/żądań zewnętrznych.

M1-12 i K11 pozostają otwarte; nadal brak wyniku CI dla tej wersji i badania kohorty albo udokumentowanej zgody opiekuna.
