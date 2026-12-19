# PF10 — Cache geometrii

Karta: [PF10](../../v4/PF.md#pf10) · M5-04 · P1 · Alfa · wymaga PF04.

- Draft ancestor: `9b1d083` (unverified WIP). Re-verified after merge parent `878ad2e`.
- Host: Linux 7.0.0-48-generic x86_64, Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz, 4 cores, MemTotal 23964884 kB
- Toolchain: Node v22.23.5, pnpm 9.15.0, rustc 1.100.1 (20ddd0171 2026-11-25)
- Status: PASS

## Zakres

Lokalny kształt (`LocalVectorShape` / `VectorPath`) jest teselowany raz. `Transform` / `Matrix2D` nie wchodzi do klucza. Cache jest LRU (Rust domyślnie 256, ten sam limit w `packages/renderer/src/geometryCache.ts`). Raster `DisplayItem::Path` i `ProjectionSession` używają `GeometryCache`. Po usunięciu wpisu kształt jest teselowany ponownie.

## Odbiór i próba negatywna

```sh
cargo test --locked -p lh-render -p lh-adapter --offline -- --test-threads=4
```

- `lh-render`: 16 passed; 0 failed; 0.06s
  - `pf10_hundred_translations_reuse_tessellation_and_control_point_edit_rebuilds_once`: 100 translacji → `tessellations == 1`, `hits == 99`, `misses == 1`; zmiana jednego punktu kontrolnego → `tessellations == 2`, raster bit-identyczny z przebiegiem bez cache.
  - `pf10_lru_eviction_negative_test_reproduces_byte_identical_raster`: pojemność 2, jedno wyparcie, ponowne rysowanie wypartego kształtu w innej translacji jest bit-identyczne z rastrem bez cache (`evictions == 2`, `tessellations == 4`).
- `lh-adapter`: 32 passed; 0 failed; 0.53s, w tym `pf10_session_exposes_geometry_cache_and_clip_inheritance_preserves_paths`.

```sh
pnpm --filter @layouthero/renderer exec vitest run src/geometryCache.test.ts
```

- 1 file, 2 tests passed (2026-12-19, ten host):
  - 100 translacji: `tessellations == 1`, `hits == 99`; edycja punktu: `tessellations == 2`, wierzchołki równe `flattenPath` + `applyMatrix`.
  - Po wyparciu LRU geometria ponownie policzona równa się przebiegowi bez cache.

## Ograniczenia

- `ProjectionSession` nadal mapuje `Rect` / `Ellipse` / `Text` na istniejące elementy listy. `DisplayItem::Path` jest podłączony do rastra, obcinania, cullingu i hit-testu; węzły dokumentu typu path nie są jeszcze osobnym rodzajem w projekcji.
```sh
CARGO_BUILD_JOBS=2 cargo build --locked --release -p lh-adapter --target wasm32-unknown-unknown --offline
```

- `Finished release profile [optimized] target(s) in 10m 41s`
- `target/wasm32-unknown-unknown/release/lh_adapter.wasm` — 6806772 bytes (2026-12-19)
- Workspace `Cargo.toml` jest w katalogu repozytorium; `benchmarks/native` nie ma własnego workspace.
