# SE09 — Granice parserów (parser limits)

Card: `docs/production-plan/v4/SE.md` §SE09 · M5-03 · P0 · Alfa · requires RS07 (archive import exists at base).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/core/src/parserLimits.ts` — explicit, injectable limits:
  - `ARCHIVE_LIMITS`: maxTotalBytes 100 MB, maxEntries 1000, maxDepth 16
    (unchanged M2-02 contract, now sourced from `types.ts` constants),
    **new** maxNameBytes 1024.
  - `SVG_LIMITS`: **new** maxBytes 2 MB, maxDepth 64, maxElements 20000.
  - Parse-time budgets: 5000 ms (archive) / 2000 ms (SVG), injectable clock for
    deterministic tests (`ParserBudget`).
  - `normalizeEntryName` (NFC) for path-conflict detection.
- `packages/core/src/archive.ts`:
  - `decodeArchiveBytes` enforces entry count, total size, name length and
    depth caps **before copying entry data out**, plus the time budget.
  - `unpackArchive` enforces count/size caps incrementally (before processing
    each entry, not after the whole package), and a **pre-pass NFC
    normalization conflict check**: distinct raw names that normalize to the
    same path invalidate the whole package before any hashing/commit.
  - `unpackArchiveBytes(bytes, options?)` passes limits/budget through.
  - Signatures remain backward compatible (optional options parameter).
- `packages/core/src/svg.ts`: `sanitizeSvg(input, options?)` rejects oversize
  input, excessive nesting depth and element count before sanitization;
  DOCTYPE/ENTITY stripping (existing) neutralizes entity-expansion corpora —
  the parser never expands entities.
- New constants exported from `types.ts`/`index.ts`
  (`MAX_ARCHIVE_NAME_BYTES`, `MAX_SVG_BYTES`, `MAX_SVG_DEPTH`, `MAX_SVG_ELEMENTS`).

## Commands actually run (real outputs)

```
$ cd packages/core && pnpm exec vitest run
 Test Files  10 passed (10)
      Tests  148 passed (148)      # 133 pre-existing + 15 new SE09 tests

$ cd packages/core && pnpm exec tsc --noEmit
(no errors)
```

Resource measurements (real test output, this machine, Node 22.23.5):

```json
{"archiveTotalDataBytes":1049562,"unpackValid1MB_ms":5.2,"rejectOversize1MB_ms":0.05,"rejectDeepSvg5000_ms":0.08,"deepSvgInputBytes":35046}
```

## Odbiór (acceptance)

Boundary pairs (valid file exactly at the limit passes; one unit above fails):
- Archive total size: valid packed archive at `maxTotalBytes` unpacks ok;
  `maxTotalBytes - 1` → "maximum size" error, no archive/entries returned.
- Entry count: exactly `maxEntries` decodes; one above → "maximum entry count".
- Depth: 16 segments decode; 17 → "maximum depth".
- Name length: 1024 bytes decode; 1025 → "maximum length".
- SVG size: exactly 200-byte injected limit sanitizes; +1 byte → unsupported.
- SVG depth: exactly at limit passes; +1 level → unsupported.
- SVG element count: exactly at limit passes; +1 → unsupported.
- Stop before write: an import guard writing only on `ok` performs **zero**
  writes for the rejected archive (test), and the decode caps fire before
  entry data is copied.
- Time budgets stop runaway input deterministically (injected clock).

## Próba negatywna (negative)

- NFC/NFD path conflict (`assets/café` vs `assets/cafe\u0301`): the whole
  package is invalidated with "Path conflict after normalization", both via
  entry list and byte container (decode passes — raw names differ — unpack
  rejects).
- Path traversal (`assets/../../etc/passwd`) still invalidates the package.
- Billion-laughs entity corpus: DOCTYPE + ENTITY stripped, no expansion,
  output bounded by input size.

## Corpus

Fixtures are generated in-test (synthetic): valid packed archives at boundary
sizes, deep/wide SVG markup, NFC/NFD name pairs, traversal names, and a
billion-laughs DOCTYPE corpus. No external files or network.

## Limitations / open gates

- The SVG depth/element scanner is regex-based (consistent with the existing
  sanitizer); malformed markup with `>` inside attribute values can skew
  counts — conservative rejection is acceptable, but a full XML parse is not
  implemented here.
- Time budgets use `performance.now()` by default; the deterministic tests
  inject a fake clock. Real-wall-clock enforcement is best-effort (checked
  per entry / per 256 tags), not a hard preemptive timeout.
- Decompression-bomb coverage applies to the length-prefixed .lhproj container
  (no compression layer exists); if a compressed container is added later,
  limits must be re-applied post-decompression.
- Image decode limits (10 MB, `validateImage`) are unchanged from M2-02.
