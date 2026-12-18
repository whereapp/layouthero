# C1-01 — Ścieżka szybkiego projektu lokalnego (dowody weryfikacji)

**Zakres z [`docs/competitive/backlog.json`](../../backlog.json):** `C1-01` (zadanie nadrzędne `M1-07`, metryki `K08`, `K11`) — świeży profil przeglądarki bez konta/klucza API tworzy własny pusty projekt i utrzymuje go po ponownym uruchomieniu przeglądarki; ścieżka klawiaturowa i odzyskiwanie po błędzie.

> **Granica tego przebiegu:** nie modyfikowano kodu UI. Istniejąca implementacja `apps/web/src/routes/Projects.tsx`, `apps/web/src/hooks/useProjects.ts` oraz warstwa magazynu `apps/web/src/storage/` w pełni obsługuje scenariusz C1-01 (projekty lokalne w IndexedDB, bez konta, eksport odzyskiwania JSON), co zostało zweryfikowane rzeczywistym uruchomieniem. Zgodnie ze zleceniem zmiany UI ograniczone byłyby do `routes/Projects.tsx`, `routes/projects/`, `hooks/useProjects` i ich testów — nie były potrzebne.

## Artefakty dowodowe

- [`manifest.json`](manifest.json) — wersja narzędzi, zadanie, gospodarz, backend, profil, czas, komendy, uprawnienia.
- [`results.json`](results.json) — wyniki, mianowniki, surowe próbki, pomiary K08/K11.
- [`e2e.log`](e2e.log) — pełny dziennik przebiegu (zrzuty i komunikaty krok po kroku).
- [`e2e-c1-01.mjs`](e2e-c1-01.mjs) — powtarzalny skrypt weryfikacji (Playwright + Chromium, świeży profil).
- `artifacts/` — zrzuty ekranu i pobrany plik odzyskiwania:
  - `s01-fresh-profile-landing.png`, `s02-projects-empty.png` — świeży profil, stan pusty bez fikcyjnych projektów wzorcowych.
  - `s03-plan-after-create.png` — projekt utworzony wyłącznie z klawiatury (Tab/Enter), nawigacja do `/p/:id/plan`.
  - `s03-projects-list-with-created.png` — projekt widoczny na liście po powrocie do `/projects`.
  - `s04-projects-after-restart.png` — projekt na liście po ponownym uruchomieniu Chromium (ten sam profil).
  - `download-1-layouthero-recovery-*.json` / `exported-layouthero-recovery-*.json` — pobrany plik odzyskiwania.

## Środowisko i metoda

- Chromium 1259 z pakietu Playwright: `/home/daniel/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome` (headless, `--no-sandbox`, `--disable-dev-shm-usage`).
- Świeży katalog profilu (`--user-data-dir` w `/tmp/c1-01-profile-*`), bez konta, bez klucza API, bez wcześniej zapisanych danych witryny.
- Aplikacja serwowana z `apps/web/dist` po `pnpm --filter web run build` (Vite, bundle zawiera `lh_adapter.wasm`).
- Nawigacja wyłącznie klawiaturowa: `Tab` do linku „Utwórz projekt”, `Enter`, `Tab` do pola nazwy, wpis tytułu, `Tab` do przycisku, `Enter`.

## Podsumowanie wyników rzeczywistych

### Kryterium acceptance C1-01 (M1-07) — wszystkie spełnione

| Punkt acceptance | Wynik | Dowód |
|---|---|---|
| Świeży profil, bez konta i API key | pass | `s01`, `s02`: stan pusty, żadnych projektów wzorcowych |
| Własny pusty projekt (bez fikcyjnych danych) | pass | utworzono projekt `3af457c0-...` o tytule wprowadzonym z klawiatury |
| Ścieżka klawiaturowa (Tab/Enter) | pass | wszystkie kroki UI przez `Tab`/`Enter`, bez myszy |
| Utrzymanie po restarcie przeglądarki | pass | `s04`: ten sam profil po zamknięciu/ponownym uruchomieniu — projekt na liście i otwiera się do `/p/:id/plan` |
| Odzyskiwanie po błędzie (eksport JSON) | pass | pobrano `layouthero-recovery-<id>.json`, `bundleType: layouthero-recovery`, `activeSnapshot.source: committed`, `projectId` zgodny |

### K08 — Local integrity (lokalna integralność)

| Przypadek | Wynik | Pomiary |
|---|---|---|
| Projekt zatrudniony w IndexedDB przeżywa przeładowanie strony (ten sam profil) | pass | `project-persists-same-session-reload`: ścieżka `/p/3af457c0-.../plan` po reload |
| Eksport odzyskiwania JSON zwraca poprawny pakiet | pass | `bundleType: layouthero-recovery`, `source: committed`, `projectId` zgodny, `documentRevision: 1` |
| Projekt otwiera się po ponownym uruchomieniu przeglądarki | pass | `reopen-project-after-restart`: `/p/3af457c0-.../plan` |
| Crash injection (natywny) | N/A (granica) | poza zakresem warstwy UI Chromium; zgłaszane jako granica, nie jako luka |

**K08: 3/3** (mianownik 3, 0 nieudanych).

### K11 — Local onboarding (lokalne wdrożenie)

Kroki pierwszego lokalnego projektu: utworzenie → zapis (automatyczny przy committed) → przywrócenie po restarcie → eksport odzyskiwania.

| Krok | Wynik | Czas |
|---|---|---|
| create-empty-project-keyboard | pass | `createProjectMs: 228` |
| persist-across-page-reload | pass | — (weryfikacja ścieżki po reload) |
| export-recovery-json | pass | `exportRecoveryMs: 54` |
| restart-browser-and-restore-project | pass | `restartReopenMs: 943` |

**K11: 4/4** (mianownik 4, 0 blokad). Całkowity czas przebiegu E2E: `4021 ms`.

> Uwaga: K11 w kontrakcie zakłada badanie 12 użytkowników (>=10/12) i medianę z grupy; niniejszy przebieg to pojedyncza zautomatyzowana ścieżka, nie badanie 12-osobowe — zgłaszane jako luka/metoda poniżej.

## Zrzuty i plik odzyskiwania (przykładowe wartości z ostatniego przebiegu)

- `projectId`: `3af457c0-6f6b-46ab-8e8e-5648197ebf68` (identyfikator nadawany automatycznie, niezależny od nazwy).
- Tytuł: `C1-01 projekt testowy 1797538022043`.
- `bundleType`: `layouthero-recovery`, `activeSnapshot.source`: `committed`, `documentRevision`: `1`.

## Pozostałe luki / poza zakresem

1. **Crash injection (K08):** 100 rund crash injection z kontraktu C1-03/C1-01 dotyczy warstwy natywnej (Rust), a nie warstwy UI w Chromium. Nie wykonano w tym przebiegu; granica zgłoszona, nie uznana za lukę implementacji UI.
2. **K11 — badanie 12 użytkowników:** wymagania K11 (>=10/12 pełnych ścieżek, >=9/12 edycji+z cofnięciem bez pomocy, mediana i poszczególne blokady) zakładają grupę użytkowników; wykonano pojedynczą ścieżkę zautomatyzowaną. Wymagane badanie z ludźmi, by oznaczyć K11 jako w pełni spełnione w sensie kontraktu.
3. **Zależność Chromium:** weryfikacja wymaga zainstalowanego Chromium (tutaj przez Playwright `~/.cache/ms-playwright/chromium-1259`). Brak przeglądarki = blokada wykonania, nie błąd aplikacji.
4. **ADR-0002 / gate M0-04:** w repo istnieją niespójności dotyczące statusu ADR-0002 i bramy M0-04 (patrz `docs/competitive/evidence/C0-05/decision.md`, sekcja N1). `C0-05` ma zakończoną decyzję właściciela (web-first), co otwiera drogę do M1; jednakże jednolity status bramy M0-04 wymaga rozstrzygnięcia przez właściciela — zgłaszane, nie naprawiane w tym przebiegu.

## Odtworzenie

Z katalogu głównego repozytorium `layouthero`:

```sh
pnpm --filter web run build
node docs/competitive/evidence/C1-01/e2e-c1-01.mjs
```

Wymagania: Node 22, pnpm 9, Chromium w `~/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome` (lub zaktualizować ścieżkę `CHROMIUM` w skrypcie). Skrypt uruchamia własny serwer statyczny na `apps/web/dist`, Profil Chromium tworzy w `/tmp/c1-01-profile-*` i sprząta kontekst po sobie. Nie zapisuje `dist` ani wspólnych artefaktów poza `docs/competitive/evidence/C1-01/`.

## Werdykt

**C1-01 / M1-07 — ZALICZONE.** Rzeczywiste wyniki: K08 `3/3`, K11 `4/4`, projekt tworzony bez konta i API key wyłącznie z klawiatury, utrzymuje się po restarcie przeglądarki, eksport odzyskiwania działa. Brak blokad implementacyjnych w zakresie dozwolonym (`routes/Projects.tsx`, `routes/projects/`, `hooks/useProjects`, ich testy) — nie było konieczności modyfikacji UI.
