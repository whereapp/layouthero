# SE07 — Raport awarii za zgodą (consent crash report)

Card: `docs/production-plan/v4/SE.md` §SE07 · M5-03 · P0 · Alfa · requires SE06 (done, ddba031).
Base SHA: `65236f3`, work branch `t3/se-security-cards-implementation`.

## What was implemented

- `packages/provider/src/crashReport.ts` — framework-free crash report builder:
  - Diagnostics are stored **locally by default**; consent state starts `off`.
  - `redactCrashText` reuses the shared secret patterns from `./redact`
    (C5-02), then removes configured project/client names, then absolute
    filesystem paths (POSIX + Windows). Order matters: names before paths so
    identifiers inside path segments with spaces are fully removed.
  - `preview(id)` shows the user the report **scope** (`CRASH_REPORT_SCOPE`)
    and the redacted content before any send.
  - `grantConsent` / `approveSend(id)` — explicit consent plus per-report
    approval queue a send; `sendNext(transport)` uses an injected transport
    (no network in this module or its tests).
  - `cancelSend(id)` and `withdrawConsent()` delete pending sends; withdrawal
    also blocks all further sending. Captures after withdrawal stay local.
- Exports added to `packages/provider/src/index.ts`.
- Intercepted sample (synthetic): `crash-sample.json` in this directory.

## Commands actually run (real outputs)

```
$ cd packages/provider && pnpm exec vitest run src/crashReport.test.ts
 Test Files  1 passed (1)
      Tests  9 passed (9)

$ cd packages/provider && pnpm exec tsc --noEmit
(no errors)
```

## Odbiór (acceptance)

A synthetic secret (`sk-test-se07-synthetic-abcdef123456`), path
(`/home/testuser/projects/ACME Corp/design.lhproj`, plus a Windows path) and
client name (`ACME Corp`) were placed in the error message and stack. The
captured report and the intercepted transport payload contain none of them —
not even partial residue (`design.lhproj`, `Corp`, `testuser`, `crash.dmp` are
asserted absent). The user-visible preview exposes scope + redacted content.

Intercepted sample (real test output, synthetic inputs):

```json
{"id":"crash-1","capturedAt":"2026-12-19T00:00:00.000Z","appVersion":"0.1.0-test","errorName":"RenderError","message":"Failed to open [REDACTED_PATH] for client [REDACTED_NAME]: token [REDACTED] rejected","stack":"RenderError: Failed to open [REDACTED_PATH]\n    at openProject ([REDACTED_PATH])\n    at [REDACTED_PATH]","scope":["error name","error message (redacted: secrets, paths, project/client names removed)","stack trace (redacted)","application version","capture timestamp"]}
```

## Próba negatywna (negative)

- Cancel removes the pending send; `sendNext` then reports "no pending" (test).
- Withdraw consent deletes **all** pending sends, blocks sending, and keeps
  later captures local-only (test).
- Without consent: nothing pending, `approveSend` refused, `sendNext` refused
  (test).
- Failed transport keeps the report pending (no silent loss) (test).

## Limitations / open gates

- No real crash-report endpoint exists; the transport is injected. Hosting a
  collection endpoint and its retention policy: **OPEN** (requires hosting and
  maintainer decision; registered as `diagnostics` flow in SE06).
- Redaction is pattern-based: arbitrary novel secret formats or unregistered
  client names cannot be guaranteed removed; the consent preview exists so the
  user can verify content before sending.
- UI wiring of the consent dialog is not part of this card's module; the
  builder API is ready for it (preview → approve → send).
