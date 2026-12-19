# AI02 Evidence — Podgląd kontekstu (context preview)

- **Card:** AI02 · M3-04 · P0 · Alfa
- **Base SHA:** `65236f3`
- **Scope implemented:** `buildContextPreview` lists the actual fields, thumbnails and texts from the document selection; layers can be unchecked (`excludedLayerIds`) and flagged private (`privateLayerIds`); `grantContextConsent` binds consent to the SHA-256 `context_hash`; `verifyContextConsent` recomputes the hash from current preview content and invalidates consent on any change; `prepareContextRequest` builds the exact outgoing payload + image descriptors only after verification; `comparePreviewToRequest` compares preview against the captured request.
- **Files:**
  - `packages/task-composer/src/context-preview.ts`
  - `packages/task-composer/src/index.ts`
  - `packages/task-composer/src/ai02.test.ts`

## Test inputs (synthetic, no user data)

- Document `doc-1` revision 3, page `page-1`, two root layers:
  - `layer-public` → `hero-frame` → text node `hero-text` (`"Welcome to the public page"`, 24px) + image node `hero-image` (`asset_ref: "assets/hero.png"`, 320×180).
  - `layer-private` (`semantic_role: "private"`) → text node `private-text` (`"Client confidential pricing draft"`).
- Token `token-brand`. No network and no external services are used.

## Odbiór — expected vs actual

**Expected:** uncheck the private layer; the preview and the captured request+image contain the same public fields/text/thumbnail, and the private text is absent from both.

**Actual (tests in `packages/task-composer/src/ai02.test.ts`):**
- Preview test: fields include `field:hero-text:name` value `"Hero heading"`; texts include the public and private text when the private layer is checked; thumbnail item `thumb:hero-image:asset` has `asset_ref: "assets/hero.png"`, `media_type: "image/png"`, `width: 320`, `height: 180`, `hash === sha256("assets/hero.png")`; token item `token:token-brand` present; layer `layer-private` flagged `private: true`.
- After `excludedLayerIds: ["layer-private"]`: `layer-private` has `included: false`, texts equal exactly `["Welcome to the public page"]`, and no field belongs to `private-text`.
- Captured request comparison: `prepareContextRequest` succeeds with granted consent; the JSON-round-tripped request is compared with `comparePreviewToRequest` → `ok: true`, `mismatches: []`; captured JSON does not contain `"confidential"` or `"Private pricing draft"`; captured `images` has 1 entry matching the preview thumbnail (`id`, `media_type`, `asset_ref`, `width`, `height`, `hash`).

## Próba negatywna — expected vs actual

**Expected:** a context hash mismatch invalidates the consent and blocks the request.

**Actual:**
- Tampering with a preview text after consent → `verifyContextConsent` returns `ok: false`, `code: CONTEXT_HASH_MISMATCH`, `expected_hash = consent.context_hash`, `actual_hash` differs; `prepareContextRequest` returns `ok: false`, `code: CONTEXT_HASH_MISMATCH`.
- Unchecking the private layer produces a different `context_hash` than the consented preview → old consent rejected with `CONTEXT_HASH_MISMATCH`.
- Explicit revocation → `verifyContextConsent` and `prepareContextRequest` return `CONSENT_REVOKED`.

## Commands run and real output

```
$ pnpm --filter @layouthero/task-composer lint
> tsc --noEmit
(exit 0, no diagnostics)

$ pnpm --filter @layouthero/task-composer test
 ✓ src/job.test.ts (14 tests)
 ✓ src/ai02.test.ts (5 tests)
 ✓ src/task-composer.test.ts (20 tests)
 Test Files  3 passed (3)
      Tests  39 passed (39)
```

`packages/task-composer/src/ai02.test.ts`: 5 tests passed.

## Limitations and open gates

- Thumbnail items are descriptors (`asset_ref`, dimensions, SHA-256 of the reference) and image request descriptors; actual image bytes/thumbnail rendering are not produced here.
- Preview/layer checkbox UI, keyboard access and focus states are not implemented in this card (model-level API only); UI integration is OPEN.
- The full K13 negative matrix is covered across AI02/AI08 tests; external-client K13 verification (AI19) remains OPEN.
- Context items outside the selected frames/tokens/external list are never read.
