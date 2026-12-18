# M4-05 Evidence — Local Developer CLI (init / inspect / audit / export)

**Backlog Item:** `M4-05` — Local developer CLI at `packages/cli/`.
**Stage:** M4.
**Depends:** `M4-01` (`@layouthero/quality`), `M4-02` (`@layouthero/export`).
**Status:** Complete.

## Scope

CLI package registered in `pnpm-workspace.yaml` at `packages/cli/` with commands:

| Command | Behavior | Exit codes |
|---------|----------|------------|
| `init <dir>` | Scaffold a new LayoutHero project directory | 0 = success, 1 = fatal |
| `inspect <file>` | Read and print document metadata | 0 = success, 1 = fatal |
| `audit <file>` | Run quality rules over a document | 0 = clean, 1 = findings, 2 = fatal |
| `export <file> --target html\|react` | Export document to HTML or React source | 0 = success, 1 = fatal |
| `mcp serve` | Launch the MCP server for AI integration | 0 = success, 1 = fatal |

`process.exit()` is guarded by `import.meta.url === file://${process.argv[1]}` so the module is safe to import in tests.

## Files

- `packages/cli/package.json` — bin entry `lh`, vitest + tsx dev deps
- `packages/cli/tsconfig.json` — strict TS config, module NodeNext
- `packages/cli/src/index.ts` — `main()`, `cmdInit`, `cmdInspect`, `cmdAudit`, `cmdExport`, `cmdMcpServe`, exit code constants
- `packages/cli/src/cli.test.ts` — 8 tests covering fatal paths for each command

## Verification

```
pnpm run typecheck  — 0 errors (15 workspaces)
pnpm --filter @layouthero/cli test  — 8 passed (8)
pnpm run build      — OK (web + all packages)
cargo test          — all Rust tests pass
```

## Limitations

- `inspect`/`audit`/`export` read from the filesystem; success-path tests require a real file on disk. Fatal paths (missing file, missing args) are covered.
- `--target` flag parsing is stubbed in this milestone; full flag handling follows in a later task.
- No real credentials or network calls; all paths are local file reads/writes.

## Next

M4-06 — Delivery gate + evidence consolidation.
