# RS04 — rozgałęzienie historii i kopia nazwanego punktu

Lokalny dowód realizacji RS04 / M1-10.02: nazwane punkty są zapisywane w IndexedDB niezależnie od kursora cofania/ponawiania, po `A → B → undo → C` ponowienie B jest wyłączone, a nazwany punkt B można otworzyć jako osobny projekt-kopię bez odtwarzania komend B na C. Dowód nie zamyka szerszego etapu M1-12 ani wymagań RS05+.

- **Gałąź:** `fix/recovery-ci`
- **Baza:** `f4b8a92` (zmiana w lokalnym, ograniczonym commicie; bez push)
- **Data:** 2026-12-18
- **Środowisko:** Linux; Node v22.23.5; pnpm 9.15.0; Python 3.14.4; Playwright 1.55.0; Chromium 140.0.7339.16
- **Dane:** syntetyczne lokalne projekty bez konta, kluczy i usług płatnych
- **Artefakt:** [rs04-report.json](rs04-report.json)
- **Skrypt:** [playwright.mjs](playwright.mjs)

## Zakres i format

- Rekord historii w wersji schematu 1 i bazie IndexedDB v3 otrzymuje opcjonalne, addytywne pole `namedPoints`; stare rekordy bez tego pola otwierają się z pustą listą. Nie zmieniono wersji bazy ani schematu historii.
- Nazwany punkt to migawka `{ id: "point-<rewizja>", name, revision, document, createdAt }`. Nazwa ma 1–80 znaków po przycięciu, dokument przechodzi ścisłą walidację, a ID i rewizje są unikalne. Limit domyślny to 20 punktów; przy zapisie zachowywane są najnowsze rewizje, a edytor odrzuca nowy punkt po przekroczeniu limitu (zmiana nazwy istniejącej rewizji jest dozwolona).
- `Nazwij bieżący punkt` zapisuje migawkę od razu w tej samej transakcji co dokument i kursor historii. Kolejne edycje zachowują nazwane punkty, nawet gdy stos `future` zostaje wyczyszczony przez nową edycję C.
- `Otwórz jako kopię projektu` w istniejącym dialogu `Historia` tworzy nowy projekt przez `copyNamedPoint`: nowe `project_id`/`document_id`, `revision: 1`, świeże znaczniki czasu, tytuł `"<tytuł źródła> — <nazwa punktu>"`, zachowane ID strony, węzłów, tokenów i komponentów oraz referencje `asset_ref`.
- Kopiowane są wyłącznie assety faktycznie referencjonowane przez migawkę punktu (bajty, SHA-256, typ, wymiary, licencja, źródło). Brakujące/odrzucone zasoby przerywają kopię przed utworzeniem projektu; projekt źródłowy i jego zasoby nie są modyfikowane.
- Kopia nigdy nie odtwarza komend B ani historii na C; nie kopiuje też stosu cofania ani nazwanych punktów źródła.

## Graf rewizji (E2E)

```text
A (rewizja 1, pusta strona)
  └─ utwórz Frame 1 → B (rewizja 2, Frame 1)  [nazwany punkt: point-2 "B"]
        ├─ cofnij → A (rewizja 3, pusta strona; future = B)
        │     └─ nowa edycja Tekst 1 → C (rewizja 4, Tekst 1; future wyczyszczone, Ponów wyłączony)
        │           └─ nazwany B nadal dostępny w Historia
        └─ kopia punktu B → nowy projekt (rewizja 1, Frame 1, nowe ID projektu/dokumentu, stabilne ID węzła, bez historii)
```

## E2E: Chromium po odświeżeniu strony

Skrypt buduje serwer statyczny z `apps/web/dist` i przechodzi zwykłą trasę `/projects -> /projects/new -> /p/:projectId/plan -> /p/:projectId/design/:pageId`.

1. **A → B:** utworzenie `Frame 1` zapisuje rewizję 2 i historię `past: 1`.
2. **Nazwanie B:** dialog `Historia` zapisuje `point-2` (`B`, rewizja 2, `Frame 1`) w rekordzie historii.
3. **Undo → C:** `Cofnij` publikuje rewizję 3, a utworzenie `Tekst 1` publikuje rewizję 4 z `future: 0`; przycisk `Ponów` jest wyłączony, a nazwany punkt B pozostaje w `namedPoints`.
4. **Odświeżenie:** `page.reload()` pokazuje rewizję 4 z `Tekst 1`, bez `Frame 1`, z wyłączonym `Ponów` i dostępną opcją `B — rewizja 2` w dialogu historii.
5. **Kopia B:** wybór punktu i `Otwórz jako kopię projektu` nawiguje pod nowy adres projektu. Kopia ma rewizję 1, `Frame 1`, brak `Tekst 1`, nowe `project_id`/`document_id`, to samo ID węzła co migawka B i brak rekordu historii.
6. **Odświeżenie kopii:** kopia nadal ma rewizję 1 i `Frame 1` pod tym samym nowym ID.
7. **Izolacja źródła:** oryginał nadal ma rewizję 4 z `Tekst 1`, ten sam `storageRevision`, puste `future` i nazwany punkt B bez zmian.

Wynik: wszystkie kroki PASS, bez błędów strony, konsoli i nieudanych żądań HTTP; w IndexedDB są dokładnie dwa projekty.

## Testy i checki

- `pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 49 testów PASS (w tym nowe: trwałość B po undo/C i reloadzie, kopia z nową tożsamością i stabilnymi ID, kopiowanie bajtów SVG i `asset_ref`, atomowa porażka przy brakującym zasobie, limit nazwanych punktów i odrzucanie niepoprawnych migawek, stary rekord bez `namedPoints`, zapis brudnych punktów przed kopią sesji, walidacja `upsertNamedPoint` oraz trasa UI nazwania B, reloadu i kopii).
- `pnpm --filter @layouthero/core exec vitest run src/commands.test.ts` — 23 testy PASS.
- `pnpm run typecheck` — PASS.
- `pnpm --filter web run build` — PASS (ostrzeżenie Vite o chunku powyżej 500 kB).
- `node docs/production-plan/evidence/RS04/playwright.mjs` — PASS w Chromium 140.0.7339.16; raport w [rs04-report.json](rs04-report.json).
- Regresja RS03/M1-12: `node docs/production-plan/evidence/RS03/playwright.mjs` PASS, `node docs/production-plan/evidence/M1-12/playwright.mjs` PASS, `pnpm --filter web exec vitest run --config vitest.headless.mts` PASS (1 test), `python3 docs/production-plan/check_v4.py` PASS. Wygenerowane ponownie pliki dowodów M1-12/RS03 nie zostały dołączone do commita RS04.

## Powtórzenie

```sh
pnpm install --frozen-lockfile
pnpm --filter web run build
node docs/production-plan/evidence/RS04/playwright.mjs
pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx
pnpm --filter @layouthero/core exec vitest run src/commands.test.ts
```

Skrypt używa Chromium zainstalowanego przez Playwright; inny plik można wskazać przez `CHROMIUM_PATH`.

## Ograniczenia i otwarte punkty

- Projekt syntetyczny w E2E Chromium nie zawiera obrazu/assetu, więc kopiowanie bajtów i referencji `asset_ref` jest zweryfikowane w teście typowanym (`storage.test.ts`, SVG z licencją i źródłem), a nie w przepływie przeglądarkowym.
- Nazwane punkty są ograniczone do 20 i przechowywane w rekordzie historii; kompakcja/retencja RS05, współdzielone zasoby RS11 i pełny dziennik operacji RS02 nie są deklarowane jako zamknięte.
- To lokalny dowód RS04; nie uruchamiano pełnego zestawu testów wszystkich pakietów ani CI. Szerszy etap M1-12 pozostaje otwarty (bramka K11/akceptacja opiekuna oraz CI).
- Istniejące niezacommitowane pliki `docs/competitive/evidence/C1-04/parity.json` i `docs/production-plan/evidence/M1-04/parity.json` pozostały nietknięte i poza commitem.
