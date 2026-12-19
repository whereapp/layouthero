# C4-01 — Evidence-linked quality rules and false-positive tracking

Status: automated gate passed.

- Stable rule IDs include: overflow/constraint rules, `CONTRAST_LOW`, token rules, `TOKEN_UNRESOLVED`, `MISSING_ASSET`, `TEXT_OVERLAP`, `TEXT_CLIPPED`, `COMPONENT_MISSING_STATES`, `KEYBOARD_PATH_MISSING`, dimension rules.
- Every issue carries severity, message and snapshot/revision evidence; new rules carry a safe fix preview (`fix.safe`, `fix.description`).
- `QualityDismissalRegistry` tracks false-positive dismissals with reason, actor, timestamp and snapshot hash; stale snapshots do not inherit dismissal.
- Test: `packages/quality/src/c4-01.test.ts` — 3 tests pass; existing suite 18 tests pass; report: `rule-report.json`.
- Limitation: text overlap/clipping uses node geometry, not rendered glyph metrics.
