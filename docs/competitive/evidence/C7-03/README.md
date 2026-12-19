# C7-03 — Extension and website verification lane

Status: **automated contract and authorized-fixture evidence complete.** No OS-level extension sandbox, distribution channel, generic hosting promise or real customer website adaptation is claimed. C6-08 remains NO-GO/PENDING MAINTAINER.

## Scope

Parent tasks: M9-01, M9-02. Acceptance: scoped extension API, permission revocation, untrusted plugin sandbox, authorized website adapter and output quality tests; no generic hosting promise.

## Code

- `packages/platform/src/extensions.ts` — manifest validation (`layouthero-extension-v1`), API semver negotiation (exact/compatible/mismatch/major/newer-API, no throws), per-project `ExtensionPermissionRegistry` (install requests only, explicit grant/deny/revoke/revokeAll, no auto-grant on update, audit log), Ed25519 signed extension packages (reuses C7-01 signing), JSON message boundary (`safeJsonParse` with size limit and forbidden prototype keys), `sanitizeUntrustedOutput` (JSON text + escaped HTML + injection scan), `ExtensionSandbox` with sample extension, proposal → explicit approval → apply flow, and permission-checked commands/panels/read/propose.
- `packages/platform/src/websiteAdapter.ts` — deterministic static HTML tokenizer/parser, simple CSS parser with `@media` breakpoints and `:root` custom properties, `extractSite` (DOM elements, boxes, computed subset, components, color/typography/spacing/radius tokens, unsupported-feature diagnostics), `buildAdaptedDocument`, RGBA pixel diff `compareRgba`.
- Authorized synthetic fixture: `packages/platform/fixtures/authorized-site/{index.html,about.html,styles.css}` — synthetic, no customer data.
- Tests: `packages/platform/src/c7-03.test.ts` (7 tests). Evidence generated: `docs/competitive/evidence/C7-03/extension-evidence.json` and `docs/competitive/evidence/C7-03/adaptation-report.json`.

## Real automated results — extension evidence

- Manifest validation: valid accepted; unknown permission, invalid id, invalid host range, duplicate permission and wrong schema rejected with explicit codes.
- API negotiation: exact 1.0.0 and compatible minor 1.4.0 accepted; host-range mismatch, major unsupported, requires-newer-api and invalid host version rejected gracefully.
- Permissions: install requested `project:read` + `project:propose` and granted none; read denied before grant, allowed after grant, denied after revoke; unrequested grant rejected (`NOT_REQUESTED`); update adding `command:register` reported `addedRequested` and `requiresConsent: true` and did not auto-grant it; revokeAll cleared grants; 7 audit entries.
- Signed packages: valid verified; tampered code (`CODE_MISMATCH`), tampered signed payload (`DIGEST_MISMATCH`), wrong key ID (`KEY_MISMATCH`), malformed package (`MALFORMED_PACKAGE`) rejected.
- Sample sandbox: with no grants 0 commands and 0 panels; after grants 1 command (`sample.rename-first`) and 1 panel (`sample.panel`); command created a proposal while revision stayed 1; apply before approval blocked (`APPROVAL_REQUIRED`); viewer approval blocked; owner approval accepted; apply renamed the root node to `root (sample)` (revision 2); after revoking `project:propose` the command returned `PERMISSION_DENIED`; after revoking `ui:panel` panels were hidden; after revoking `command:register` invocation blocked.
- Message boundary: valid JSON accepted; non-string (`MESSAGE_NOT_STRING`), `__proto__`/`constructor.prototype` (`FORBIDDEN_KEY`), invalid JSON (`MESSAGE_INVALID_JSON`) and oversized (`MESSAGE_TOO_LARGE`) rejected; prototype pollution absent.
- Untrusted output: malicious output containing "IGNORE PREVIOUS INSTRUCTIONS <script>…" was flagged `ignore_instructions`, `<script>` was HTML-escaped, and the document stayed unchanged.

## Real automated results — adaptation report

- Extraction (2 fixture pages, 19 elements, 9 boxed): components `about-hero`, `button`, `card`, `footer`, `header`, `hero`; colors `#1d4ed8`, `#16a34a`, `#ffffff`, `#f4f6fb`, `#0f172a`, `#e2e8f0`; font family `Arial, sans-serif`; spacing `8px`, `16px`; radius `12px`; breakpoint `(max-width: 480px)`; clean fixture has 0 diagnostics.
- Media query verified: `.hero` width 560px at 640px viewport and 320px at 420px viewport.
- Unsupported syntax probe produced diagnostics `SCRIPT_NOT_EXECUTED`, `IFRAME_UNSUPPORTED`, `SHADOW_DOM_UNSUPPORTED`, `EXTERNAL_ASSET_UNSUPPORTED`.
- Adapted document: valid under core `validateStrict`; HTML export supported, 0 errors/0 warnings; semantic tags `<header>`, `<main>`, `<footer>`, `<button>` present; token variables `--lh-token-*` present; absolute geometry preserved; canonical JSON round-trip identical.
- Visual comparison (RAN, local Chromium + real Rust WASM renderer at 640×480): 928 differing pixels = **0.3021%**, max channel delta 146, declared tolerance channel 16 / max diff 0.5% → **withinTolerance: true**. The rectangle renderer subset does not consume token bindings, so projection used the same literal solid paints; export kept tokens.

## Pending / not claimed

- The sandbox is an **in-process API + JSON message boundary**, not an OS-level process/network/filesystem sandbox. Sample extension is a TypeScript module, not a separately packaged executable.
- No extension marketplace, distribution channel, signing-key custody policy or installation UI; no generic website hosting/arbitrary-site adaptation promise.
- Real customer websites and private adapters are out of scope and not in the repo; any future adapter must be a separate signed/sandboxed extension with explicit authorization.
- Static extraction does not execute JavaScript, does not implement a full CSS cascade (simple selectors/last matching declaration), does not fetch external assets, and reports unsupported Shadow DOM/iframes/fonts as diagnostics. Visual comparison covers the synthetic fixture only.
- Browser visual comparison depends on a local Chromium binary; if missing it is recorded as `PENDING PREREQUISITE`, not failed silently.
- Maintainer gates C6-08, C7-01, C7-02 and any release approval remain open.

## Reproduce

```sh
pnpm --filter @layouthero/platform run test
pnpm --filter @layouthero/platform run lint
```
