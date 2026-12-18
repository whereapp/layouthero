# LayoutHero — Contributor Docs Supplement (M5-05)

## Setup
```bash
git clone https://github.com/whereapp/layouthero.git
cd layouthero
pnpm install --frozen-lockfile   # Node 22, pnpm 9.15.0
```

## Verification commands (from repository root)
| Command | Purpose |
|---------|---------|
| `pnpm run typecheck` | TypeScript typecheck across 15 workspaces |
| `pnpm test` | All package unit tests (vitest) |
| `pnpm run build` | Web production build (apps/web/dist) |
| `cargo test --locked --workspace --all-targets` | Rust unit tests |
| `cargo clippy --locked --workspace --all-targets` | Rust lint |
| `cargo build --locked --workspace --release` | Rust release build |
| `cargo build --locked --target wasm32-unknown-unknown -p lh-core -p lh-layout -p lh-text -p lh-render --release` | Rust WASM build |

## CI
Runs install lockfile, lint, typecheck, unit tests, build, schema/fixture checks, E2E smoke, dependency/license scan on PRs and main (`.github/workflows/ci.yml`).

## Security reporting
See SECURITY.md — use GitHub private vulnerability reporting or private maintainer contact. Never public issue with exploit details. Fake credentials/fixtures only in tests (AGENTS.md).

## License
AGPL-3.0-only. Submit original changes under AGPL-3.0-only and confirm authority. Third-party libraries retain own licenses (see LICENSING.md, LICENSES/).

## Branch / PR workflow
See CONTRIBUTING.md — fork, focused branch from main, describe problem/solution/acceptance, run checks, open PR linking issue, never require real API keys in CI.
