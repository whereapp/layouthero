# M1-12 — test pełnego przebiegu edycji

Lokalny przebieg przeszedł na produkcyjnym buildzie aplikacji w Chromium. Do zamknięcia M1-12 potrzebny jest wynik GitHub Actions dla tej wersji oraz badanie K11 z udziałem kohorty albo udokumentowana zgoda opiekuna na odstępstwo. Te wyniki techniczne nie zamykają etapu.

Playwright tworzy projekt bez konta, dodaje ramkę, czeka na zapis w IndexedDB i cofa edycję. Następnie dodaje kolejną ramkę przed przeładowaniem. Po przeładowaniu sprawdza zapisaną rewizję, obecność ramki, aktywne `Cofnij` i wyłączone `Ponów` (RS03 zapisuje historię), po czym naprawdę cofa i ponawia edycję sprzed przeładowania jako rewizje 5 i 6. Na końcu czeka na zapis i pobiera kopię odzyskiwania. Test renderowania wczytuje tę samą kopię i porównuje PNG z natywnego `lh-cli` i z WASM. Oba obrazy są identyczne bajt w bajt.

- [playwright-report.json](playwright-report.json) zawiera przebieg oraz numery rewizji.
- [recovery-export.json](recovery-export.json) zawiera kopię z syntetycznego projektu testowego.
- [headless-render-report.json](headless-render-report.json) zawiera wynik porównania renderów.
- [phase4/README.md](phase4/README.md) zawiera lokalny przebieg Chromium dla tworzenia, zmiany nazwy i przełączania stron (8/8 punktów, 12 screenshotów), w tym zapis/reload, undo/redo, deep link `/design/overview` i przekierowanie po cofnięciu utworzenia aktywnej strony. Ten przebieg nadal nie zamyka M1-12 ani K11.
- [phase3-followup/README.md](phase3-followup/README.md) zawiera osobną naprawę regresji układu M1-05 z phase 3 (panel Library 210 px z tokenu `--desktop-layers`, zawijanie wierszy biblioteki, szuflada 390 px): 4/4 punkty, 6 screenshotów, prawdziwy klik i dotyk na `Wstaw instancję` z wstawieniem instancji. Nie zmienia baseline phase 3 i nie zamyka M1-12 ani K11.
- Lokalne checki z 2026-12-18: `pnpm run typecheck` — PASS; `pnpm --filter web exec vitest run src/storage/storage.test.ts src/editor/editor.test.tsx src/routes/designAssets.test.tsx` — 54 testy PASS; `pnpm --filter web run build` — PASS z ostrzeżeniem o chunku powyżej 500 kB; `node docs/production-plan/evidence/M1-12/playwright.mjs` — PASS w Chromium 140; `node docs/production-plan/evidence/RS03/playwright.mjs` — PASS w Chromium 140; `node docs/production-plan/evidence/RS04/playwright.mjs` — PASS w Chromium 140. Test Vitest wypisał ostrzeżenia React `act(...)` w testach edytora, ale zakończył się sukcesem. Te lokalne wyniki nie zamykają bramki K11/CI ani etapu M1-12. Lokalne checki phase4 z 2026-12-18: `pnpm run typecheck` — PASS; `pnpm --filter @layouthero/core test` — 122/122 PASS; `pnpm --filter web test` — 224/224 PASS; `pnpm --filter web run build` — PASS; `cargo check`, `cargo clippy`, `cargo test` i `cargo build --release` dla workspace — PASS z istniejącymi ostrzeżeniami; `node docs/production-plan/evidence/M1-12/phase4/walkthrough.mjs` — 8/8 PASS.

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
