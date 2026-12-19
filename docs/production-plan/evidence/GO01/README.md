# GO01 / K11 — materiały praktyczne badania 12 uczestników

**Status:** materiały przygotowane; **badanie z udziałem ludzi nie zostało przeprowadzone**. Arkusz wyników jest pusty. To nie jest nowa specyfikacja ani zamknięcie bramki K11/M1-12.

Źródła istniejącego protokołu: [GO01](../../v4/GO.md#go01), [K11](../../../competitive/BENCHMARKS.md) (tabela progów), [C1-06](../../../competitive/evidence/C1-06/README.md) (sekcja 5, luka K11) i [M1-12](../M1-12/README.md). Zasady repozytorium: [AGENTS.md](../../../../AGENTS.md).

## 1. Zamrożony kandydat

- **Gałąź:** `fix/recovery-ci`
- **Dokładny SHA kandydata:** `dbbd38e9043741df01c9584816bd2b5256fd9e26` (`dbbd38e`)
- **Zbudowany bundel produkcyjny** z tego SHA (lokalnie, 2026-12-19):
  - `apps/web/dist/lh_adapter.wasm` — `6 388 521 B`, SHA-256 `ddcbda4c998f86bc1fea74c7e5a8cf2c7aa6b57d0bb581a83f19d60334cbdc33`
  - `apps/web/dist/assets/index-DRmMyGJk.js` — SHA-256 `a4b6673d255b3fc29c87ae6cdecbcac06ede45492037df255ba391a9489da5ed`
  - `apps/web/dist/assets/index-DRKz9T0m.css` — SHA-256 `5598fac916bb268e3e2ad30ac7f174c91071fdfac9f1cae58c65ad121b77cfcd`
- **Zmienne (dirty) pliki parity** (`docs/competitive/evidence/C1-04/parity.json`, `docs/production-plan/evidence/M1-04/parity.json`) nie należą do tych materiałów i zostały poza commitem.

Uczestnicy widzą wyłącznie ten lokalny build z tego SHA. Każda zmiana kodu po badaniu unieważnia zebrane wyniki dla tego kandydata.

## 2. Powtarzalny start — istniejące lokalne workflows

Z korzenia repozytorium, Node 22 i pnpm 9.15.0 (kroki jak w [M1-12](../M1-12/README.md)):

```sh
git checkout dbbd38e9043741df01c9584816bd2b5256fd9e26
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown -p lh-adapter
cargo build --locked --release -p lh-cli
pnpm --filter web run build
pnpm --filter web preview --host 127.0.0.1 --port 4173 --strictPort
```

Adres dla uczestnika: `http://127.0.0.1:4173/` (przekierowuje na `/projects`). Serwer działa tylko lokalnie (`127.0.0.1`). Przed każdym uczestnikiem prowadzący otwiera **świeży profil przeglądarki** (osobny profil/okno incognito, bez wcześniejszych danych IndexedDB). Po zakończeniu uczestnika zamyka profil; nie kopiuje projektów między uczestnikami.

## 3. Wejście: pusty projekt syntetyczny (bez konta i bez AI)

Zgodnie z protokołem C1-06/K11 uczestnik zaczyna od pustej listy projektów i tworzy **własny pusty projekt** przez `/projects/new`:

- bez konta, bez klucza API, bez AI, bez danych makietowych i bez danych osobowych;
- wybór startera: pusty projekt (bez zestawu startowego);
- stała neutralna nazwa próbnego dokumentu: `K11 Badanie`;
- brak importu plików zewnętrznych i brak prywatnych projektów.

Nie używaj istniejącego `recovery-export.json` z M1-12 jako danych wejściowych — protokół pierwszego przepływu wymaga pustego projektu utworzonego w UI.

## 4. Neutralna instrukcja uczestnika

Plik do odczytania bez zmian: [instrukcja-uczestnika.md](instrukcja-uczestnika.md). Prowadzący nie dodaje podpowiedzi, nie pokazuje kroków i nie nazywa przycisków ponad tekst instrukcji.

Mierzone są dwa wyniki K11 (bez zmian progów):

1. **Pełna ścieżka:** pierwsza lokalna edycja, zapis, ponowne otwarcie i eksport odzyskiwania.
2. **Ograniczona edycja i cofnięcie bez pomocy:** jedna zmiana + cofnięcie, wykonane samodzielnie, bez interwencji prowadzącego.

## 5. Zasady prowadzącego: czas, pomoc, rezygnacje

### Czas

- Zegar startuje, gdy prowadzący skończy czytać instrukcję, a przeglądarka jest gotowa na `/projects`.
- Zegar zatrzymuje się, gdy uczestnik zakończy pełną ścieżkę (pobrał i zapisał plik eksportu odzyskiwania), zrezygnuje albo przerwie.
- Zapisuj czas w minutach z dokładnością do `0,1 min`.
- Pauza jest dozwolona tylko dla awarii technicznej po stronie środowiska (serwer, przeglądarka, brak miejsca na dysku). Zapisuj czas pauzy i przyczynę; nie wliczaj go do czasu zadania. Namysł uczestnika nie jest pauzą.
- Mediana: dla 12 kodów posortuj czasy zakończonych pełnych ścieżek; przy parzystej liczbie to średnia dwóch środkowych wartości. Podaj mianownik i liczbę rezygnacji. Jeśli brak zakończonych ścieżek, wpisz jawny brak pomiaru — nie wymyślaj mediany.
- Lokalna reguła operacyjna (nie jest progiem K11): po około 15 minutach bez postępu prowadzący może zakończyć próbę jako nieukończoną/timeout. Uczestnik może zrezygnować w każdej chwili.

### Pomoc

- Pomoc jest dozwolona tylko na prośbę uczestnika lub gdy uczestnik utknie. Prowadzący zapisuje każde zdarzenie pomocy: etap, wywołanie, typ (podpowiedź słowna / wskazanie / poprawka techniczna) i dokładne słowa lub czynność.
- Prowadzący nie pokazuje rozwiązań, nie klika za uczestnika i nie sugeruje skrótów.
- **Pełna ścieżka – ukończenie:** uczestnik sam wykonuje wymagane kroki; pomoc słowna jest dozwolona, ale musi być policzona w `full_path_help_events`. Jeśli prowadzący wykona krok w aplikacji, odnotuj to i oznacz ścieżkę jako nieukończoną samodzielnie.
- **Edycja i cofnięcie bez pomocy:** `scoped_edit_undo_no_help = 1` tylko gdy uczestnik samodzielnie wykonał ograniczoną zmianę i cofnięcie, a liczba zdarzeń pomocy na tym zadaniu wynosi `0`. Każda podpowiedź słowna lub interwencja daje `0`.
- Pomoc techniczna wyłącznie przy środowisku (np. restart lokalnego serwera) nie jest pomocą w zadaniu, ale zapisz ją w `notes` wraz z czasem pauzy.

### Rezygnacje i dane

- Uczestnik może zrezygnować w każdej chwili bez podawania przyczyny i bez nacisku.
- Rezygnacje pozostają w mianowniku `12` i w raporcie. Nie zastępuj automatycznie zrezygnowanego kodu nową osobą; jeśli właściciel później zdecyduje o uzupełnieniu składu, opisz to osobno.
- Zbieraj wyłącznie kod `P01`–`P12` i dane zadania. Nie zapisuj imion, kontaktów, nagrań, treści prywatnych ani danych osobowych. Arkusz jest anonimowy.
- Przed startem wymagana jest świadoma zgoda uczestnika według zasad repozytorium; zgody nie są przechowywane w tym arkuszu ani w repozytorium.
- Nie publikuj, nie wysyłaj zaproszeń, nie kontaktuj osób i nie wydawaj środków w ramach przygotowania tych materiałów.

## 6. Arkusze

- [arkusz-wynikow.csv](arkusz-wynikow.csv) — pusty anonimowy arkusz na 12 kodów (`P01`–`P12`) z kolumnami rezygnacji, pomocy i czasu. Brak wiersza = brak danych, nie zero.
- [podsumowanie.csv](podsumowanie.csv) — puste progi odbioru i miejsce na wyliczone wartości; wypełniaj dopiero po rzeczywistym badaniu.

## 7. Progi odbioru K11 / GO01 (bez zmian)

| Miara | Próg | Mianownik |
|---|---|---:|
| Pełna ścieżka pierwszej lokalnej edycji, zapisu, przywrócenia i eksportu | `>= 10/12` | `12` (w tym rezygnacje) |
| Ograniczona edycja i cofnięcie bez pomocy | `>= 9/12` | `12` (w tym rezygnacje) |
| Mediana czasu | podana z mianownikiem albo jawny brak | zakończone pełne ścieżki |
| Przeszkody i rezygnacje | wymienione indywidualnie, anonimowo | wszystkie 12 kodów |

Automaty i pilotaż nie zastępują osób. Bez wyników 12 uczestników lub bez udokumentowanej decyzji właściciela o odstępstwie K11/M1-12 pozostaje otwarte.

## 8. Dry-run lokalnego setupu (nie-ludzki, bez wyników badania)

Wykonano wyłącznie lokalny dry-run środowiska 2026-12-19 na `dbbd38e9043741df01c9584816bd2b5256fd9e26`, **nie z udziałem ludzi**. To nie jest wynik K11 i nie wypełnia arkusza.

- Środowisko: Node `v22.23.5`, pnpm `9.15.0`, Chromium `160.0.8195.19`.
- Build z sekcji 2 zakończył się sukcesem; hash WASM i bundli zapisano w sekcji 1.
- `pnpm --filter web preview --host 127.0.0.1 --port 4173 --strictPort` odpowiedział HTTP 200 dla `/`, `/projects/new` (`text/html`) i `/lh_adapter.wasm` (`application/wasm`, `6 388 521 B`).
- Bezgłowy smoke (świeży kontekst, nie-ludzki): `/` → `/projects`; przycisk utworzenia projektu → `/projects/new` z komunikatem „Nie wymaga konta ani AI”; utworzenie pustego projektu `K11 Badanie` → `/p/:id/plan`; przejście do `Design`, `Design canvas` widoczne, WASM HTTP 200, dodanie `Frame 1`, komunikat „Zapisano lokalnie”; `0` błędów konsoli i strony.
- Nie uruchamiano badania z uczestnikami. Arkusze pozostały puste.

## 9. Otwarte blokady (stan po lokalnym commicie)

- **Ludzkie:** badanie K11 z 12 osobami nie zostało przeprowadzone. Brakuje zgód, rekrutacji, przebiegu, 12 anonimowych wyników (w tym rezygnacji) i wyliczonych progów albo jawnej decyzji właściciela o odstępstwie (M1-12.02).
- **Hosted CI:** wynik GitHub Actions dla tego SHA nie został uruchomiony ani sprawdzony. Lokalny dry-run, build i wcześniejsze lokalne przebiegi nie zastępują hosted CI (`.github/workflows/ci.yml`, `.github/workflows/m1-12.yml`).
- **Odbiór/akceptacja:** brak scalenia i decyzji opiekuna w issue #2 dla M1-12 i C1-06 (M1-12.01, M1-12.03). Ten commit jest wyłącznie lokalny; nie wykonano push, merge ani publikacji.
- **Następne istniejące zadanie M2 (`M2-01`, automatyczny układ):** formalnie zależy od `M1-12` ([`docs/production-plan/backlog.json`](../../backlog.json), V4 `#m2-01`), więc jest **formalnie zablokowane** do zamknięcia M1-12 (K11/CI/akceptacja). V4 pozwala przed zamknięciem M1 przygotowywać przykłady, pomiary i przegląd trwających prac, ale to nie zamyka zależności ani bramki. W repozytorium istnieje już lokalny dowód M2-01; nie zmienia on formalnej zależności.
