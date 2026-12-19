# SE10 — Izolacja podglądu (preview isolation)

Card: `docs/production-plan/v4/SE.md` §SE10 · M5-03 · P0 · Alfa.
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/export/src/previewIsolation.ts` — framework-free preview session:
  - `PREVIEW_SANDBOX = "allow-scripts"` — **no `allow-same-origin`**: the
    generated HTML runs in an opaque origin with no access to editor storage,
    cookies or DOM. `referrerPolicy: "no-referrer"`.
  - `PREVIEW_CSP` — `default-src 'none'`; inline scripts/styles only;
    `img-src data: blob:`; `connect-src 'none'` (no network); no frames, forms
    or base URI. Injected as a meta tag in the srcdoc wrapper.
  - `previewPayload()` — the only data handed to the preview: project markup,
    CSP and a per-session random bridge token. The document store, working
    data and provider tokens never enter the payload.
  - `handleMessage({origin, data})` — origin allowlist (default `["null"]`,
    the srcdoc opaque origin) **and** session-token check; unknown origins,
    invalid tokens and unknown message types are ignored without touching the
    document. Mutations are **disabled by default**; when explicitly enabled
    they route through `DocumentStore.applyBatch` (validated command API,
    stale-revision conflict detection, undo/redo preserved).
- Exports added to `packages/export/src/index.ts`.

## Commands actually run (real outputs)

```
$ cd packages/export && pnpm exec vitest run
 Test Files  2 passed (2)
      Tests  15 passed (15)      # 8 pre-existing + 7 new SE10 tests

$ cd packages/export && pnpm exec tsc --noEmit
(no errors)
```

## Odbiór (acceptance)

Test preview shows the project (real `exportHtml` output of a DocumentStore
document is embedded in srcdoc) without access to working data or tokens:
- sandbox attribute is exactly `allow-scripts` (no same-origin),
- CSP meta present with `connect-src 'none'`,
- payload keys are exactly `html`, `csp`, `bridgeToken`; a synthetic host
  secret and store internals (`ordered_root_ids`, `active_branch`) are absent
  from everything the preview receives,
- handshake from the allowed origin with the session token is handled and
  reports the current revision.

## Próba negatywna (negative)

- Message from `https://evil.example.com` (unknown origin) carrying a valid
  mutation request → ignored ("unknown origin"), `store.getRevision()`
  unchanged (test).
- Invalid token / unknown message type / non-object data → ignored, document
  unchanged (test).
- Mutation attempt from the allowed origin with mutations disabled (default)
  → denied, document unchanged (test).
- Enabled mutations: stale `expected_revision` → `REVISION_CONFLICT`, document
  unchanged; valid apply increments revision; undo/redo work afterwards (test).
- Malformed mutation request → rejected without touching the document (test).

## Limitations / open gates

- apps/web has no preview iframe panel yet; this card delivers the isolation
  session API (`iframeAttributes()` maps 1:1 onto an `<iframe>`). Wiring a
  visible preview panel is editor UI work outside SE10's scope.
- Isolation is enforced by browser sandbox/CSP semantics; the tests verify the
  policy artifacts and bridge behavior, not a real browser iframe (no browser
  is launched in unit tests). A browser-level isolation probe belongs with the
  preview panel UI work.
- The bridge token is a session capability, not a provider credential; it is
  generated with `crypto.getRandomValues` and never persisted.
