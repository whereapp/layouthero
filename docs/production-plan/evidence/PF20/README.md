# PF20 — Render z archiwum

**Zadanie:** `PF20` (M2-02, wymaga RS07/RS10). **Wynik:** warstwy `image` są rozwiązywane po SHA-256 do zapisanych bajtów projektu i rysowane w UI, na miniaturze projektu oraz w kanwie renderera przez wspólny przebieg kompozycji; brak zasobu pokazuje na warstwie akcję **Podepnij zasób**.

## Co zmieniono

- `apps/web/src/canvas/assetLayers.ts`
  - `collectImageLayers()` zbiera widoczne warstwy `image` z geometrią z projekcji renderera (`SceneBox`), pomijając warstwy i przodków ukrytych.
  - `drawImageLayers()` rysuje zasoby na kanwie 2D po przekazaniu sceny RGBA z renderera (`drawImage`), w kolejności malowania. Zasób jest pobierany wyłącznie z mapy `sha256 -> data URL` zbudowanej z bajtów IndexedDB.
  - `assetDataUrl()` buduje data URL; SVG jest wcześniej sanityzowany przy imporcie i renderowany przez `Image`/`drawImage` jako obraz, nigdy jako inline HTML.
  - `composeSceneThumbnail()` składa miniaturę projektu z PNG renderera i warstw obrazów (zwraca `null` w jsdom, więc testy zachowują fallback PNG).
- `apps/web/src/canvas/CanvasViewport.tsx`
  - Nowe propsy: `assetUrls`, `assetsLoading`, `onReattachAsset`.
  - Po `putImageData` renderer rysuje obrazki na tej samej kanwie; anuluje nieaktualne rysowanie przy zmianie dokumentu/zasobów.
  - Warstwy `image` są uwzględnione w hit-testach (renderer oznacza je `painted: false` z kodem `UNSUPPORTED_ASSET`), więc można je zaznaczać na kanwie.
  - Brakujący zasób: prostokąt zastępczy na warstwie (`data-missing-asset`, `data-node-id`, `role="group"`, etykieta „Brak zasobu dla warstwy …”) z przyciskiem **Podepnij zasób** i ukrytym polem `Plik zasobu do ponownego podpięcia`.
  - `data-image-layers` na kanwie zapisuje zrzut rozwiązanych warstw (ID węzła, SHA-256, box), co jest też podstawą manifestu dowodu.
- `apps/web/src/routes/Design.tsx`
  - Buduje `assetUrls` z wczytanych zasobów projektu i przekazuje je do `CanvasViewport`.
  - `handleReattachAsset()` waliduje SVG/PNG/JPEG (limit `MAX_ASSET_BYTES`, sanityzacja SVG, `validateImage` dla bitmap), zapisuje nowy zasób przez `assetPersistence.save()`, aktualizuje `asset_ref` węzła przez `UpdateNode` z podglądem i komendą, a po chwili autosave rewizja jest trwała.
- `apps/web/src/projects/useProjectThumbnails.ts`
  - Dla projektów z warstwami `image` wczytuje zasoby przez `listProjectAssets()` i komponuje miniaturę z obrazami; bez dostępnej kanwy 2D zostaje dotychczasowy PNG.
- `apps/web/src/canvas/canvas.css`
  - Style brakującego zasobu na warstwie (czerwona przerywana ramka, etykieta, widoczny przycisk akcji).
- Testy:
  - `apps/web/src/canvas/assetLayers.test.ts` — zbieranie widocznych warstw z boxem projekcji, pomijanie ukrytych, data URL.
  - `apps/web/src/routes/designImages.test.tsx` — brak zasobu na warstwie Brand Logo, przycisk Podepnij zasób, sanityzacja wstawionego SVG, zapis zasobu, `UpdateNode.asset_ref`, zniknięcie placeholdera.

## Dowód przeglądarkowy

Plik [playwright.mjs](./playwright.mjs) uruchamia zbudowaną aplikację z `apps/web/dist` w czystym profilu Chromium, blokuje wszystkie żądania poza lokalnym serwerem statycznym (offline), tworzy trzy projekty z szablonów i sprawdza:

| Szablon | Zasób (SHA-256) | Użycia | Piksele koloru obrazu w boxie | Placeholdery | Zrzut |
|---|---|---|---|---|---|
| `kit-saas` / PF20 SaaS | `1ec0647e…05be` (image/svg+xml, 247 B) | 1 | 825 (kolor `#5849D5`) | 0 | [pf20-kit-saas.png](./screenshots/pf20-kit-saas.png) |
| `kit-commerce` / PF20 Commerce | `917aafea…5ed0` (image/svg+xml, 254 B) | 1 | 560 (kolor `#10B981`) | 0 | [pf20-kit-commerce.png](./screenshots/pf20-kit-commerce.png) |
| `kit-mobile` / PF20 Mobile | `c3e56b57…118d` (image/svg+xml, 256 B) | 1 | 968 (kolor `#4F46E5`) | 0 | [pf20-kit-mobile.png](./screenshots/pf20-kit-mobile.png) |

Dla każdego szablonu skrypt sprawdza też:

- w IndexedDB zasób ma klucz `projectId:sha256`, a SHA-256 zapisanych bajtów zgadza się z `asset_ref` warstwy i manifestem;
- projekcja renderera zwraca box warstwy `image` (np. 96×32 dla SaaS, 64×64 dla Commerce/Mobile), a w tym boxie na kanwie są piksele koloru z SVG;
- brak placeholderów brakującego zasobu.

Wyświetlanie na kanwie widać na zrzutach: logo SaaS, emblemat Commerce i ilustracja Mobile są narysowane w swoich ramkach. Lista projektów pokazuje 3 miniatury `data:image/png;base64,…` skomponowane z obrazami ([pf20-projects.png](./screenshots/pf20-projects.png)).

### Próba negatywna — brak zasobu i ponowne podpięcie

Na projekcie PF20 Commerce skrypt usuwa zasób z panelu Assets, zamyka panel i sprawdza warstwę `Product Emblem`:

1. Na kanwie pojawia się placeholder z `data-missing-asset=917aafea…5ed0`, etykietą „Brak zasobu” i przyciskiem **Podepnij zasób** ([pf20-missing-asset.png](./screenshots/pf20-missing-asset.png)); w IndexedDB nie ma już zasobu projektu.
2. Przycisk otwiera wybór pliku; skrypt podpina [pf20-replacement.svg](./pf20-replacement.svg) (magenta `#FF00AA` z białym kołem).
3. Placeholder znika; renderer rysuje nowy obraz w tym samym boxie 64×64 (3 442 piksele `#FF00AA`), a warstwa ma `asset_ref = e2c47999…f816`.
4. Po autosave w IndexedDB jest jeden zasób projektu z tym SHA-256 i `usageCount = 1`; strona pokazuje nowy obraz ([pf20-reattached.png](./screenshots/pf20-reattached.png)).

Raport: [pf20-report.json](./pf20-report.json) (`ok: true`, 3/3 szablony `passed`, próba negatywna `passed`, 0 błędów konsoli/strony/HTTP, 0 zewnętrznych żądań).

Manifest zasobów i użyć: [pf20-manifest.json](./pf20-manifest.json) — dla każdego projektu: `projectId`, `documentId`, tytuł, zasoby (`sha256`, `computedSha256`, MIME, rozmiar, wymiary, `assetKey`, `usageCount`), węzły `image` (`nodeId`, `name`, `assetRef`, `geometry`) i zrzuty; osobna sekcja `negative` po ponownym podpięciu.

## Komendy i wyniki

```sh
pnpm --filter web exec vitest run \
  src/canvas/assetLayers.test.ts \
  src/routes/designImages.test.tsx \
  src/projects/useProjectThumbnails.test.tsx \
  src/routes/designAssets.test.tsx
# 14 passed

pnpm --filter web exec vitest run src/canvas/canvas.test.tsx
# 54 passed (regresja kanwy)

pnpm run typecheck
# PASS dla wszystkich 15 pakietów

pnpm --filter web run build
# PASS (ostrzeżenie Vite o chunku > 500 kB)

pnpm --filter web exec vitest run src/storage/archiveImport.test.ts src/routes/projectsArchive.test.tsx src/routes/designArchive.test.tsx src/kits/starterKits.test.ts
# 11 passed (regresja RS07/RS10)

node docs/production-plan/evidence/PF20/playwright.mjs
# ok: true, 3/3 szablony passed, negatywna passed
```

## Ograniczenia

- Rdzeń Rust/WASM nadal nie dekoduje bajtów obrazów: `projectShapes` zwraca warstwy `image` z `painted: false` i diagnostyką `UNSUPPORTED_ASSET`. Rozwiązanie SHA-256 do SVG/bitmapy i narysowanie obrazu odbywa się w przebiegu kompozycji strony (ta sama kanwa renderera w `CanvasViewport` oraz miniatury projektów), a nie w `RendererScene.rgba/png` z WASM. Eksport samego `scene.png` z WASM nie zawiera obrazów.
- Brak obsługi przycinania obrazu do ramki rodzica (clip) w przebiegu kompozycji; geometria pochodzi z projekcji, a szablony mieszczą obraz w ramce. Ukryte warstwy i ukryci przodkowie są pomijani.
- Test jednostkowy działa w jsdom bez kanwy 2D, więc kompozycję pikseli i miniatur potwierdza dowód przeglądarkowy, nie test jednostkowy.
- Nie aktualizowano wpisu w GitHub #2; wymagany komentarz: `PF20 DONE — render obrazów z zapisanych zasobów po SHA-256 w Design i miniaturach, placeholder brakującego zasobu z akcją Podepnij zasób; dowód docs/production-plan/evidence/PF20/README.md; następne PF21`.
