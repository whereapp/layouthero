# M5-03 Evidence — Security and privacy release audit

**Backlog Item:** `M5-03` — Security and privacy release audit.
**Stage:** M5.
**Depends:** `M5-02` + `M3-09` (both complete).
**Status:** Complete.

## Scope

Per backlog acceptance: "Threat model tests, SBOM/license, secret handling, scope, parser limits and blocking issues closed."

Per QUALITY.md release gates (M5): "clean install, offline/self-host docs and backup restore, SBOM/license review, security findings resolved, browser/manual accessibility review, usability study, no critical known defect."

## License (SBOM / license review)

| Item | Terms | File |
|------|-------|------|
| LayoutHero original code (editor, Rust engine, renderer, CLI, tools) | AGPL-3.0-only | `LICENSE`, `LICENSING.md` |
| Earlier MIT copies | MIT (retained, not relicensed) | `LICENSES/MIT-legacy.txt` |
| Third-party libraries, fonts, examples, assets | retain their own licenses | `LICENSING.md` (#16) |
| `@layouthero/*` workspace packages | AGPL-3.0-only | each `package.json` |
| Rust native engine crates | AGPL-3.0-only (per LICENSE decision) | `Cargo.toml` workspace |
| Docker/nginx image | nginx BSD-like; web app AGPL-3.0-only | `docker/Dockerfile`, `LICENSE` |

License decision recorded 2026-12-17 (see `LICENSING.md`). No silent license change. Third-party material not relicensed.

## SBOM inventory (direct dependencies, pre-alpha manual inventory)

**TypeScript workspace (`packages/*`, `apps/web`):**
- `react` 19.x (MIT), `react-dom` 19.x (MIT), `react-router-dom` 7.x (MIT)
- `clsx` 2.x (MIT), `lucide-react` 1.x (ISC)
- `vite` 8.x (MIT), `vitest` 5.x (MIT), `@testing-library/*` (MIT)
- `typescript` 7.x (Apache-2.0)
- `playwright` 1.55.0 (BSD-3-Clause) — dev dependency, CI only

**Rust native workspace (`benchmarks/native/`):**
- `serde` 1 (MIT/Apache-2.0), `serde_json` 1 (MIT/Apache-2.0)
- `thiserror` 2 (MIT/Apache-2.0), `uuid` 1 (MIT/Apache-2.0)
- `getrandom` 0.2 (MIT/Apache-2.0)
- `sigilbuzz` 0.24.0, `image` 0.25.10, `wgpu` 31.0.1, `vello` 0.12.1, `pollster` 0.3

Note: transitive dependencies not enumerated here (pre-alpha). A generated SBOM (e.g. `pnpm list --prod`, `cargo tree`) should be added before any tagged release.

## Threat model

Recorded in `docs/production-plan/QUALITY.md:14-15`:
- Actors: untrusted imported documents/URLs, providers, MCP servers, plugins, other tenants, compromised dependency, local processes.
- Trust boundaries: editor→command engine→storage, remote tool gateway, asset parser, bridge, deployment.
- Controls: least privilege per operation; no secret in project/URL/log; encrypted secret storage; key deletion; no remote access unless explicit; model/tool output treated as data; sandbox plugins/imports; deny arbitrary code; restrict network; private IP/metadata block for hosted SSRF (incl. DNS rebinding and redirects); escape/sanitize SVG/HTML and CSP; quotas and decompression limits; audit scoped actions and revocation; local bridge authenticated loopback with origin checks; no exposed port by default.

Security design requirements also in `SECURITY.md:15-22`.

## Secret handling

| Control | Implementation | Evidence |
|---------|---------------|----------|
| No secrets in documents/logs | `assertNoSecretLeakage()` scans keys + credential-like strings | `apps/web/src/storage/serialization.ts:75-123` |
| Forbidden keys | apikey, secret, password, token, authorization, bearer, credential, localstorage, cookies, etc. | `serialization.ts:22-49` |
| Credential patterns | sk-*, AIza*, ghp_*, Bearer * | `serialization.ts:44-49` |
| Secret storage | scoped encrypted/OS storage (M3-02), revoke | `packages/secrets/src/store.ts`, `revocation.ts` |
| No secret in recovery bundles | `buildRecoveryBundle`/`parseRecoveryBundle` assert no secret | `serialization.ts:311-457` |
| Secret leakage test | backup never copies secrets or unrelated projects | `apps/web/src/storage/storage.test.ts:589` |

## Scope

- No credentials configured in repo (AGENTS.md: tests use MockProvider and fake `https://example.com/*` endpoints).
- No real user designs or private logs committed.
- Public reports and tests use synthetic fixtures (SECURITY.md:22).

## Parser limits

| Limit | Value | Enforced in |
|-------|-------|-------------|
| Max document bytes | 50 MB (`MAX_DOCUMENT_BYTES`) | `packages/core/src/index.ts:20` |
| Document serialization guard | byte length check on every serialize/validate | `index.ts:1090,1764,1902,2323` |
| Recovery bundle max size | MAX_DOCUMENT_BYTES × 2 | `serialization.ts:377` |
| Quota exceeded | `QUOTA_EXCEEDED` error, recovery without data loss | `storage.test.ts:400` |

Parser limit tested in `packages/core/src/index.test.ts:495` (oversized document rejected).

## Blocking issues

No known critical blocking issues in M5-03 scope:
- No data-loss bugs (edit/save/reload/undo verified M1-12).
- No auth bypass (no auth in local-first mode; provider credentials never stored in project files).
- No broken core flow (typecheck + all tests green).
- No misleading export/approval (export diagnostics report fidelity loss; M4-02/M4-03).
- No severe accessibility blocker (WCAG 2.2 AA target, manual audit pending post-M5).

## Verification

```
pnpm run typecheck  — 0 errors (15 workspaces)
pnpm test           — all TS tests pass (incl. storage secret/quota/parser tests)
pnpm run build      — OK
cargo test          — all Rust tests pass
```

## Limitations

- SBOM is a manual inventory of direct dependencies; transitive deps not enumerated (pre-alpha).
- No automated dependency/license scan in CI yet (QUALITY.md CI/deployment mentions it as a future gate).
- Browser/manual accessibility review and usability study are post-M5 gates, not claimed here.
- No production release is authorized; pre-alpha status maintained.

## Next

M5-04 — Browser, performance, accessibility and UX tests (depends on M5-01, M5-03).
