# LayoutHero — Alpha Release Notes (template)

## Version
v0.1.0-alpha (pre-release) — tag PENDING maintainer authorization

## Date
[TBD by maintainer]

## License
AGPL-3.0-only (see LICENSE, LICENSING.md decision 2026-12-17)

## What this release contains
Pre-alpha local-first design workspace. Specifications, document model, command engine, layout adapter, renderer, provider adapters (mock + HTTP), MCP server/client, permissions, encrypted secret store, SVG/image asset validation, HTML/CSS/React exporters, CLI, optional self-host Docker image.

No runtime editor features or compatibility guarantees beyond tested fixtures. Not a production release.

## What is NOT included
- Server-side backend / user accounts / multi-tenancy
- Live AI providers (mock provider only; real providers require permission/secret verification)
- OpenPencil as production dependency (ADR-0002 not formally accepted)
- Proprietary file-format compatibility claims (Figma/Penpot adapter is feasibility spike only)
- Paid service, marketplace, desktop packaging (M7+)

## Known limitations (open items)
- T-03 SSRF: provider adapter accepts arbitrary endpoint URL; no private/metadata IP blocklist (local-first default)
- T-12: endpoint block() has no effect on check() (fix: consult block map by hostname)
- Vite dev/preview server does not start in some environments; browser matrix uses Node http static server over dist/

## Installation
```bash
git clone https://github.com/whereapp/layouthero.git
cd layouthero
pnpm install --frozen-lockfile
pnpm run typecheck && pnpm test && pnpm run build
```

## Self-host (optional)
```bash
docker build -t layouthero/web -f docker/Dockerfile .
docker run -p 8080:80 layouthero/web
curl http://localhost:8080/healthz   # -> "ok"
```

## Security
Report vulnerabilities privately per SECURITY.md (GitHub private vulnerability reporting or maintainer contact). Never open public issue with exploit details.

## Source availability (AGPL Section 13)
For any networked modified deployment, prominently offer Corresponding Source at no charge over the network, including build and installation materials.
