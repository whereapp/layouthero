# M1-12 — test pełnego przebiegu edycji

Lokalny przebieg przeszedł na produkcyjnym buildzie aplikacji w Chromium. Do zamknięcia M1-12 potrzebny jest wynik GitHub Actions dla tej wersji oraz badanie K11 z udziałem kohorty albo udokumentowana zgoda opiekuna na odstępstwo. Te wyniki techniczne nie zamykają etapu.

Playwright tworzy projekt bez konta, dodaje ramkę, czeka na zapis w IndexedDB i cofa edycję. Po przeładowaniu sprawdza zapisaną rewizję i brak historii poprzedniej sesji. Następnie tworzy ramkę, cofa i ponawia edycję w nowej sesji, czeka na zapis i pobiera kopię odzyskiwania. Test renderowania wczytuje tę samą kopię i porównuje PNG z natywnego `lh-cli` i z WASM. Oba obrazy są identyczne bajt w bajt.

- [playwright-report.json](playwright-report.json) zawiera przebieg oraz numery rewizji.
- [recovery-export.json](recovery-export.json) zawiera kopię z syntetycznego projektu testowego.
- [headless-render-report.json](headless-render-report.json) zawiera wynik porównania renderów.
- Lokalne checki techniczne z 2026-12-18: `pnpm run typecheck` — PASS; `pnpm --filter web exec vitest run src/storage/storage.test.ts` — 19 testów PASS; `pnpm run build` — PASS z ostrzeżeniem o chunku powyżej 500 kB; `node docs/production-plan/evidence/M1-12/playwright.mjs` — PASS w Chromium 140; `pnpm --filter web exec vitest run --config vitest.headless.mts` — 1 test PASS, obraz PNG native/WASM identyczny. Test storage sprawdza import `save_as_new` bez podanych ID i zachowanie jawnie podanych ID.

## Powtórzenie przebiegu

Z korzenia repozytorium, z Node 22 i pnpm 9:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
rustup target add wasm32-unknown-unknown
cargo build --locked --release --target wasm32-unknown-unknown -p lh-adapter
cargo build --locked --release -p lh-cli
pnpm --filter web run build
node docs/production-plan/evidence/M1-12/playwright.mjs
pnpm --filter web exec vitest run --config vitest.headless.mts
```

Skrypt domyślnie używa Chromium zainstalowanego przez przypiętą wersję Playwright. Lokalnie można podać ścieżkę innego Chromium przez `CHROMIUM_PATH`. Powyższy test renderowania obejmuje ramkę utworzoną w projekcie. Parytet tekstu i elips jest sprawdzany w C1-04.
