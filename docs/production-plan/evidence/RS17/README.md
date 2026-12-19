# RS17 — Zgodność magazynu

**Baza:** `46789ce` (scalenie `7980dae` z `469556a` na gałęzi `t3/finish-rs17-verify-rs14-16`). Dowód poniżej pochodzi z drzewa roboczego tego commita, przed jego zapisaniem.
**Wynik:** po restarcie profilu zwykłego Chromium 140 i Firefox 162 projekt z ramką `Frame 1` otwiera się ponownie. Zanim da się edytować, baner ostrzega, gdy przeglądarka nie potwierdza trwałego magazynu albo zapis IndexedDB jest ograniczony. Odmowa IndexedDB nie włącza zapisu sama: edycja jest wstrzymana, aż użytkownik kliknie „Włącz tryb tymczasowy”; projekt wtedy jest tylko w pamięci karty i znika po przeładowaniu. WebKit pozostaje **OPEN**.

## Co zmieniono

- `apps/web/src/storage/compatibility.ts`: sonda IndexedDB (otwarcie, zapis, sprzątanie) i `navigator.storage.persisted()`. Stany: `available`, `restricted` (quota), `denied`, `unavailable`.
- `apps/web/src/storage/storageCapabilityStore.ts`: stan sondy i `editingGate` — edycja czeka na wynik sondy; przy odmowie IndexedDB zostaje zamknięta, dopóki tryb tymczasowy nie jest włączony.
- `apps/web/src/storage/temporaryMode.ts`: flaga `sessionStorage` `layouthero:temporary-mode`, ustawiana tylko przyciskiem.
- `apps/web/src/storage/temporaryRepository.ts`: ten sam `createCheckpointRepository()` co IndexedDB, ale magazyn w pamięci karty. Brakujące operacje (kosz, import, duplikacja) zwracają jawny błąd zamiast udawać zapis.
- `apps/web/src/components/StorageCompatibilityBanner.tsx`: baner ostrzeżenia, przycisk trybu tymczasowego i `StorageEditingGate`.
- `apps/web/src/App.tsx`, `apps/web/src/routes/Projects.tsx`, `apps/web/src/main.tsx`: sonda startuje przed pierwszym rysowaniem; nowy projekt i płótno nie otwierają się przed wynikiem sondy; przy odmowie IndexedDB przycisk „Utwórz projekt” jest wyłączony.
- `apps/web/src/storage/temporaryMode.test.tsx`: odbiór (ostrzeżenie przed edycją, restartowa semantyka w teście bramki) i próba negatywna (odmowa IndexedDB → świadomy tryb tymczasowy).
- `docs/production-plan/evidence/RS17/playwright.mjs`: macierz Chromium i Firefox.

## Odbiór — po restarcie otwórz projekt lub uprzedź o braku trwałości przed edycją

Dowód z [rs17-report.json](./rs17-report.json) (Playwright 1.55.0, 2026-12-19T18:54:58.308Z). `navigator.storage.persisted()` w obu przeglądarkach headless zwraca fałsz, więc baner trwałości jest widoczny **zanim** kliknięto „Utwórz projekt”. Zapis w IndexedDB i tak przeżył restart profilu.

| Przeglądarka | Profil | Przed edycją | Po restarcie |
|---|---|---|---|
| Chromium 140.0.7339.16 | zwykły | ostrzeżenie o braku potwierdzenia trwałości | projekt `RS17 chromium normal` i `Frame 1` otwarte |
| Firefox 162.0 (`firefox-1586`, `executablePath`; Playwright 1.55 oczekuje rewizji 1490) | zwykły | to samo ostrzeżenie | projekt `RS17 firefox normal` i `Frame 1` otwarte |
| Chromium 140.0.7339.16 | ograniczony zapis (`indexedDB.open` rzuca `QuotaExceededError`) | „Zapis do IndexedDB jest ograniczony…” zanim kliknięto tworzenie; tryb tymczasowy sam się nie włączył | utworzenie zwróciło „Przekroczono limit magazynu lokalnego.”; po restarcie projektu nie ma, ostrzeżenie zostaje |
| Firefox 162.0 | ograniczony zapis, ten sam błąd quota | to samo | to samo |

Zrzuty: [rs17-chromium-normal-reopened.png](./rs17-chromium-normal-reopened.png), [rs17-firefox-normal-reopened.png](./rs17-firefox-normal-reopened.png), [rs17-chromium-restricted-warning.png](./rs17-chromium-restricted-warning.png), [rs17-firefox-restricted-warning.png](./rs17-firefox-restricted-warning.png).

## Próba negatywna — odmowa IndexedDB umożliwia świadomy tryb tymczasowy

W obu przeglądarkach `indexedDB.open` rzuca `SecurityError`:

- baner `storage-unavailable` oferuje „Włącz tryb tymczasowy”;
- `create-project-locked` jest wyłączony, a `temporary-mode-notice` nie istnieje, dopóki użytkownik nie kliknie;
- po kliknięciu i przeładowaniu widać komunikat trybu tymczasowego, da się utworzyć projekt i dodać `Frame 1` (`Zapisano lokalnie` w pamięci karty);
- kolejne przeładowanie pokazuje „Projekt nie został znaleziony.” — dane nie zostały w IndexedDB.

Zrzuty: [rs17-chromium-temporary-mode.png](./rs17-chromium-temporary-mode.png), [rs17-firefox-temporary-mode.png](./rs17-firefox-temporary-mode.png).

Testy jednostkowe `RS17` (15) obejmują klasyfikację błędów, ostrzeżenie przed odsłonięciem edytora, brak edytora do czasu kliknięcia trybu tymczasowego oraz repozytorium w pamięci (zapis, konflikt rewizji, jawna odmowa importu).

## Komendy i wyniki (2026-12-19)

```sh
cargo build --locked --offline --target wasm32-unknown-unknown -p lh-adapter --release
# exit 0; target/wasm32-unknown-unknown/release/lh_adapter.wasm 6.4M

pnpm --filter web run build
# exit 0; offline service worker version 10cb405f1ca8, 4 pliki precache, dist/lh_adapter.wasm 6,670.25 kB

pnpm --filter web exec vitest run src/storage/temporaryMode.test.tsx
# 1 file passed, 15 tests passed (20:00:49, vitest 5.1.2, bez stderr)

timeout 900 node docs/production-plan/evidence/RS17/playwright.mjs
# exit 0; ok: true; chromium i firefox; webkit status OPEN
```

## Ograniczenia i otwarte bramy

- **WebKit OPEN.** Playwright 1.55.0 szuka `webkit-2203`. Lokalnie jest tylko `webkit-2405` (`pw_run.sh`). Proces startuje i zgłasza wersję 26.0, ale `newPage` nie kończy się w 15 s (`rs17-report.json` → `webkit.error`). Nie pobierano przeglądarki z sieci. Macierz nie zawiera wyniku WebKit.
- Ograniczony zapis w macierzy to wstrzyknięty `QuotaExceededError` na `indexedDB.open` w prawdziwej przeglądarce, nie systemowy limit dysku. Firefox 162 jest nowszy niż rewizja 1490 przypisana do Playwright 1.55.0; uruchomiono go przez `executablePath`.
- `navigator.storage.persisted()` w tych profilach headless zwraca fałsz, więc baner trwałości jest widoczny także wtedy, gdy IndexedDB przeżywa restart. To zgodne z odbiorem (otwarcie projektu oraz uprzedzenie).
- Nie aktualizowano wpisu w GitHub #2.
