# Privacy data-flow register (SE06)

> The **privacy policy text** for users is a separate legal document and remains
> **DRAFT — pending maintainer/legal approval**. This register is the engineering
> artifact required by SE06: it maps the data flows that actually exist at this
> revision, with recipient, verifiable basis, retention and deletion path per
> category. It is enforced by `packages/secrets/src/dataFlows.ts`
> (`createDataFlowGate`): unknown or disabled flows are blocked before sharing.

Base revision: see `docs/production-plan/evidence/SE06/README.md`.

## Flow register (current, local-first pre-alpha)

| Category | Data | Recipient | Purpose | Basis / verification | Retention | Deletion |
|---|---|---|---|---|---|---|
| local-project | Documents, assets, history (IndexedDB v2 / local files) | none — local only | Editing user's own designs | Local processing; inspect `apps/web/src/storage/indexedDbRepository.ts` (no network sync in local mode) | Until user deletes project / clears storage | Project delete removes document, assets, history keys |
| local-secrets | Provider credentials (AES-GCM-256 encrypted) | none — local only | Optional provider auth | User enters credential; verify `packages/secrets` store keeps ciphertext only | Until revoked/expired/deleted | `SecretStore.delete` / `deleteByScope`; revocation makes value unrecoverable |
| provider-request | Context excerpts sent to a user-configured AI endpoint | User-configured endpoint only (allowlisted per profile, SE11) | Explicitly requested AI assistance | Explicit opt-in per session/profile; endpoint checker + secret scope + consent gate | Provider policy (external); local session history only | Revoke/delete endpoint secret; clear history; provider-side per its policy |
| diagnostics | Crash diagnostics, local by default (SE07) | none by default; maintainer endpoint only after explicit consent | Fix user-reported crashes | Consent per report; redacted preview before send (SE07 tests) | Local queue until sent/cancelled/withdrawn | Cancel / withdraw consent deletes pending sends |
| logs | Session/operation logs; self-host `access_log off` | none — local only | Debugging, undo/audit | Local-only; QUALITY.md self-host config; no telemetry calls | Session lifetime; journal compaction (RS02/RS05) | Clear storage / delete local log files |
| backups | Local pre-migration copies, restore drills | none — local only | Recovery | Local copies of user's own data; `migrateWithBackup`, C5-02 restore drill | Until superseded/removed | Delete local backup files |
| telemetry | **None collected or sent** | none — flow absent | n/a | Absence of telemetry endpoints; any future flow must register before shipping | n/a | n/a |

## Rules enforced by code

1. Every flow record must name recipient, purpose, verifiable basis, retention
   and deletion (`validateFlowRecord`); incomplete records cannot register.
2. Unknown flows are disabled before sharing (`canShare`/`share` deny).
3. Disabled flows never share; provider requests, diagnostics and telemetry are
   off by default and require explicit enable/consent.
4. Deletion paths reference concrete mechanisms (store deletion APIs, project
   delete, consent withdrawal), not promises.

## Review status

- Engineering register: implemented and tested (`dataFlows.test.ts`).
- User-facing privacy policy, GDPR-style disclosures and any processor
  agreements: **OPEN — pending maintainer/legal approval** (legal text is not
  drafted here beyond this register; no compliance claim is made).
- Cloud/account flows (SE08, CL package) are out of scope at this revision;
  they must be registered before any cloud feature ships.
