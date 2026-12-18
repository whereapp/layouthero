# M5-02 — Optional Self-Host Packaging and Storage

## Status
Complete. Evidence: `docker/Dockerfile`, `docker/nginx.conf`, `docker/docker-compose.yml` + client-side backup/restore in `apps/web/src/storage/`.

## What was delivered

### 1. Docker image (optional self-host)
Multi-stage image that builds the web app with pnpm (frozen lockfile) and serves it with nginx.

- `docker/Dockerfile` — two-stage build:
  - Stage 1 `builder`: `node:22-alpine`, pnpm 9.15.0 via corepack, `pnpm install --frozen-lockfile`, `pnpm run build`
  - Stage 2: `nginx:1.27-alpine`, copies `dist/`, serves static files, exposes port 80
- `docker/nginx.conf` — SPA fallback (`try_files $uri $uri/ /index.html`), `/healthz` endpoint, static asset caching (1y, immutable), security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), access logging off
- `docker/docker-compose.yml` — `web` service on `8080:80`, healthcheck on `/healthz`, restart `unless-stopped`, labels for component/license/self-host

### 2. Backup and restore (client-side, no server DB)
LayoutHero is local-first: projects live in the browser's IndexedDB. No server-side database is required.

- `apps/web/src/storage/` — `exportBackup()` and `parseRecoveryBundle()` with unit tests (`apps/web/src/storage/__tests__/`)
- Recovery bundle is a client-side export/import; no telemetry or server-side storage

### 3. How to build and run
```bash
docker build -t layouthero/web -f docker/Dockerfile .
docker run -p 8080:80 layouthero/web
# or
docker compose -f docker/docker-compose.yml up -d
curl http://localhost:8080/healthz   # -> "ok"
```

## Notes
- This image is **optional**. LayoutHero works fully offline/local-first without it.
- No server-side database, no telemetry, no user accounts.
- License: AGPL-3.0-only.
