# Lokalna weryfikacja CI — `ba59c15`

- **Weryfikowany commit:** `ba59c1564af4618b65fbf2b5ec00d0b9c8caf2f0` (`fix/recovery-ci`)
- **Środowisko:** Node `v22.23.5`, pnpm `9.15.0`, Rust `1.100.1`, Playwright `1.55.0`, Chromium `160.0.8195.19`.
- **Instalacja:** `pnpm install --frozen-lockfile` — PASS.

## Wyniki

| Zakres | Wynik |
|---|---|
| `pnpm run typecheck`, `pnpm test`, `pnpm run build` | PASS; build produkcyjny web zakończony. Pozostało ostrzeżenie o chunku Vite >500 kB. |
| `cargo fmt --check --all`, `cargo clippy --locked --workspace --all-targets`, `cargo test --locked --workspace --all-targets`, `cargo build --locked --workspace --release` | PASS. Clippy wypisał ostrzeżenia lint/dependency, bez błędów. |
| CI WASM (`lh-core`, `lh-layout`, `lh-text`, `lh-render`) oraz M1-12 (`lh-adapter`, `lh-cli`) | PASS, build release. |
| `cargo audit` (`0.23.0`) | Kod wyjścia 0; jedno dozwolone ostrzeżenie `RUSTSEC-2024-0436` dla nieutrzymywanego `paste`, bez dostępnej poprawki. |
| `pnpm --filter web exec vitest run src/storage/storage.test.ts src/hooks/useProjects.test.ts src/routes/Projects.test.tsx` | PASS, 90 testów. |
| `pnpm --filter web exec vitest run --config vitest.headless.mts` | PASS, 2 testy; raport porównania renderów wskazał identyczne PNG native/WASM bajt w bajt. |
| Chromium: M1-12, RS03, RS04, RS05, RS06, RS12, M1-07.04 | PASS odpowiednio 12/12, 9/9, 8/8, 4/4, 9/9, 9/9 i 10/10 kroków. Użyto świeżego `apps/web/dist` i Chromium `160.0.8195.19`. |

RS03 i RS05 ujawniły przestarzałe oczekiwania na IndexedDB v4. Implementacja na tym SHA używa v5 z magazynem `trash`. Zaktualizowano wyłącznie asercje wersji i listę magazynów tych testów; oba przebiegi przeszły po korekcie. Raporty i screenshoty wygenerowane podczas testów przywrócono do wcześniejszych bajtów.

## Różnice od hosted CI

Hosted GitHub Actions nie zostały uruchomione ani sprawdzone. Lokalnie wykonano polecenia z `.github/workflows/ci.yml` i `.github/workflows/m1-12.yml`, łącznie z audytem, WASM oraz headless renderem. Chromium lokalny był `160.0.8195.19`; M1-12 workflow pobiera przeglądarkę przypiętą przez Playwright `1.55.0`, więc wersja może być inna. To lokalny wynik i nie zastępuje statusu hosted CI.

Brama K11 (kohorta lub zatwierdzone odstępstwo) oraz akceptacja opiekuna pozostają otwarte. Dwa wcześniej zmienione pliki parity pozostały poza stagingiem i commitem.
