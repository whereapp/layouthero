# C5-02 — Ops report: optional self-host (Docker)

Maszynowy odpowiednik: [`ops-report.json`](ops-report.json) (`ok: true`, tryb `full-image`).
Pełny log budowania (końcówka): [`selfhost-build.log`](selfhost-build.log).

## Przebieg (rzeczywisty, Docker 29.1.3, 2026-12-19)

1. **Build obrazu** — `docker build -t layouthero/web:c5-02 -f docker/Dockerfile .`
   - `pnpm install --frozen-lockfile` (root, potem pełny workspace: +158 paczek),
   - `tsc -b && vite build` w `apps/web` — `vite v8.4.4`, `✓ built in 866ms`,
   - stage `nginx:1.27-alpine` z `docker/nginx.conf`.
2. **Start i gotowość** — kontener `lh-c5-02-drill` (`-p 18080:80`):
   - `GET /healthz` → `200 "ok"`,
   - własny HEALTHCHECK obrazu: `docker inspect` → `healthy`,
   - nagłówki: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
   - SPA fallback: `GET /projects/does-not-exist` → `index.html` (`<!doctype html`).
3. **Zepsuta konfiguracja (M5-02.01: start ≠ gotowość)** — kontener `lh-c5-02-broken`
   z niepoprawnym `default.conf`:
   - kontener wystartował, ale nginx zakończył się `[emerg] unexpected end of file ... default.conf:2`,
   - stan kontenera: `exited`, `/healthz` nieosiągalny — kontrola gotowości odróżnia start od gotowości.
4. **Offline (M5-02: brak wymuszonej telemetrii / zależności sieciowych)** — kontener
   `lh-c5-02-offline` z `--network none`:
   - stan `running`, `docker exec ... wget -qO- http://127.0.0.1/healthz` → `ok`
   - serwowanie działa bez jakiejkolwiek sieci zewnętrznej; `access_log off` w nginx.
5. **Sprzątanie** — wszystkie trzy kontenery usunięte (`docker rm -f`).

## Znalezione i naprawione błędy packagingu (w zakresie C5-02)

- `docker/Dockerfile`: `pnpm install` przed skopiowaniem workspace'ów instalował tylko
  zależności roota → `tsc: not found` przy buildzie. Dodano drugi `pnpm install --frozen-lockfile`
  po `COPY apps/web packages`.
- `docker/Dockerfile` + `docker/docker-compose.yml`: HEALTHCHECK używał `http://localhost` —
  busybox wget rozwiązuje `localhost` do `::1`, a nginx nasłuchuje tylko na IPv4 → healthcheck
  zawsze nieudany. Zmieniono na `http://127.0.0.1`.
- Dodano `.dockerignore` (bez niego kontekst budowania zawierał `target/` ~13 GB i `node_modules`).

## Ograniczenia

- Drill serwuje statyczny build; nie obejmuje reverse-proxy/TLS ani wolumenów danych
  (LayoutHero jest local-first — dane w IndexedDB przeglądarki, kontener nie ma bazy).
- Odzyskiwanie danych po awarii: [`restore-drill.json`](restore-drill.json)
  (pack → plik tymczasowy → restore archiwum `.lhproj`, porównanie rewizji/zasob/hashy,
  odrzucenie kopii uszkodzonej i obciętej).
