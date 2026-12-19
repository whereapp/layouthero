# M2-02 — Assets and safe import/export archive (dowody)

**Uzupełnienie RS07:** pełny manifest i atomowy import `.lhproj` do nowego projektu w IndexedDB opisuje [dowód RS07](../RS07/README.md). Ograniczenie nr 1 poniżej (import tylko w pamięci sesji `Design.tsx`) zostało zastąpione przez RS07.

**Zakres z [`docs/production-plan/BACKLOG.md`](../../BACKLOG.md) (`M2-02`) i [`docs/production-plan/SCREENS.md`](../../SCREENS.md) (ekrany 6, 25):**
- Hasz SHA-256 zasobów (`sha256Hex` przez Web Crypto API), metadane MIME, rozmiar i wymiary, bez ścieżek bezwzględnych i sekretów.
- Sanityzacja SVG (`sanitizeSvg` w `packages/core/src/svg.ts`): usuwanie `DOCTYPE`/`ENTITY`, `<script>`, `<foreignObject>`, atrybutów `on*`, niebezpiecznych URI (`javascript:`, `data:`, `vbscript:`, `file:`) w `href`/`xlink:href`/`src` oraz niebezpiecznych `url(...)` w `style`, z jawnymi diagnostykami (`stripped` / `unsupported`).
- Walidacja PNG/JPEG (`validateImage` w `packages/core/src/image.ts`): weryfikacja sygnatury magic-bytes, odczyt wymiarów i limit `MAX_IMAGE_BYTES`.
- Bezpieczne archiwum `.lhproj` (`packArchive` / `unpackArchive` w `packages/core/src/archive.ts`): struktura `manifest.json` + `document.json` + `assets/<sha256>`, twarde odrzucanie path traversal (`..`, `/`, `~`, `\`, `:`, `\0`), limity rozmiaru (`100 MB`), liczby wpisów (`1000`) i głębokości (`16`), weryfikacja spójności SHA-256 i rozmiaru przed zatwierdzeniem.
- UI (`apps/web/src/components/ImportWizard.tsx`, `AssetPanel.tsx`, integracja w `apps/web/src/routes/Design.tsx`): podgląd walidacji/diagnostyk przed potwierdzeniem importu, brak mutacji dokumentu przed potwierdzeniem, przeglądarka zasobów (widok siatki/listy, wyszukiwanie, wstawianie węzła `image` z `asset_ref` i usuwanie).

## Wyniki testów

```sh
pnpm run typecheck
pnpm --filter @layouthero/core test
pnpm --filter web exec vitest run src/components/ImportWizard.test.tsx
```

- **`pnpm run typecheck`**: 0 błędów (`@layouthero/core`, `@layouthero/renderer`, `web`).
- **`packages/core`**: **97 passed** (`assets.test.ts`: 42, `tokens.test.ts`: 5, `index.test.ts`: 30, `commands.test.ts`: 20).
- **`apps/web` (`ImportWizard.test.tsx`)**: **11 passed** (4 testy `ImportWizard`, 7 testów `AssetPanel`).

## Jawne ograniczenia

1. W `Design.tsx` import `.lhproj` weryfikuje archiwum przed potwierdzeniem, natomiast pełna podmiana całego dokumentu i zapis binarny zasobów w IndexedDB/OPFS pozostaje poza zakresem tej warstwy M2-02 (przechowywanie w sesji `Design.tsx`).
2. Wyodrębnienie wymiarów SVG i podgląd bitmap przez `lh-adapter` w natywnym Rust/WASM są zaplanowane jako rozszerzenie kolejnych etapów; `CreateNode` tworzy węzeł `image` z kanonicznym `asset_ref` równym SHA-256.
