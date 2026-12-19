# C3-04 — Adversarial input and permission hardening

Status: automated gate passed.

- Added `AdversarialGuard`, audit metadata redaction, path-root checks, network target checks and untrusted input scanning in `@layouthero/permissions`.
- `PermissionManagerImpl.audit` redacts secret-like fields.
- Test: `packages/permissions/src/c3-04.test.ts` — 19 tests pass.
- Negative matrix: `negative-matrix.json`.
- Limitation: no external penetration test; network allow/deny checks are unit-tested.
