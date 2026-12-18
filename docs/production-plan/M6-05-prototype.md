# LayoutHero — Prototype Interactions and Presentation (M6-05)

## Status
Prepared. Awaiting maintainer review. No implementation claim beyond tested alpha.

## Acceptance (BACKLOG.md: M6-05)
"Flow links, preview, back/reset and unsupported interaction diagnostics." V3 views: 26 Prototype connections, 27 Present & preview. Dependencies: M6-02 (done).

## Source of truth
`docs/production-plan/SCREENS.md` views 26–27 (reference definitions). This document references them; does not duplicate screen specs.

## 1. Flow links (view 26)
- Connect triggers to destinations/overlays (view 26 interaction).
- Validate missing targets: dangling edge, invalid event, circular flow warning are detected and reported (view 26 exceptions).
- Preview follows defined connections and supports back navigation (view 26 acceptance).
- A flow link is a specification-level connection between screen states; it does not mutate canonical document data.

## 2. Preview and presentation (view 27)
- Present selected start frame (view 27 interaction).
- Navigate interactions within the prototype (view 27 interaction).
- Reset prototype to start state (view 27 interaction).
- User tests journey without editing canonical data (view 27 acceptance) — preview is read-only; no canonical mutation during presentation.
- No start frame and missing destination are flagged as exceptions (view 27 exceptions).

## 3. Back / reset behavior
- Back navigation returns to the previous frame in the current flow (view 26 acceptance).
- Reset returns the prototype to its start frame (view 27 interaction).
- Neither back nor reset writes to the canonical document; they operate on the prototype playback state only.

## 4. Unsupported interaction diagnostics
Diagnostics are raised (not silently ignored) for:
| Diagnostic | Trigger | View |
|------------|---------|------|
| Dangling edge | trigger with no valid destination | 26 |
| Invalid event | unsupported trigger event type | 26 |
| Circular flow warning | flow that loops back on itself | 26 |
| No start frame | prototype has no designated start frame | 27 |
| Missing destination | link target frame absent or unreachable | 27 |

Each diagnostic includes a reason and points to the affected screen/node where applicable.

## 5. Read-only guarantee
- Prototype preview renders from a copy/isolated render of the proposed state (M3-05 isolated render diff principle).
- No canonical mutation during generation/preview (M3-04/M3-05).
- Apply/reject of prototype changes (if any) follows the proposal flow with scoped approval + revision check (M3-05/M3-06).

## 6. View-to-task mapping (M6-05)
| View | Screen | Owner task | Key acceptance |
|------|--------|------------|----------------|
| 26 | Prototype connections | M6-05 | Preview follows defined connections and supports back navigation |
| 27 | Present & preview | M6-05 | User tests journey without editing canonical data |

## 7. Dependencies satisfied
- M6-02 (Product Map and screen inventory): done — provides frame/screen inventory as flow link targets

## 8. Known limitations
- Prototype interactions are a specification artifact; no interactive prototype UI implemented in alpha (pre-alpha per AGENTS.md)
- No claim that prototype state images exist today (SCREENS.md: mockups reference only)
- Flow links are document-model connections, not VCS branches (see M6-04 for branch/merge)

## 9. Signoff
- Flow links defined: yes (section 1)
- Preview/back/reset defined: yes (sections 2, 3)
- Unsupported interaction diagnostics defined: yes (section 4)
- Read-only guarantee stated: yes (section 5)
- View-to-task mapping complete: yes (section 6)

Maintainer review required before M6-05 signoff (HANDOFF.md). Link one focused PR with task ID M6-05.

## Next (M6)
- M6-06 Code component mapping and Git handoff (depends M4-06, M6-01 — both done)
- M6-07 Host plugins and local bridge (depends M4-04, M3-08, M5-03 — all done)
