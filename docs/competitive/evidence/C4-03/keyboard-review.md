# C4-03 keyboard path review checklist

Status: **pending human sign-off** (the delivery agent did not execute a manual keyboard review).

Reviewer must verify on the packaged `source/*.html` and React export:

- [ ] Tab order follows visual reading order on desktop and at 768 px.
- [ ] Every interactive element (button/link/textbox) is reachable with Tab and operable with Enter/Space.
- [ ] Focus indicator is visible on every interactive control.
- [ ] No keyboard trap; Shift+Tab returns in reverse order.
- [ ] Screen-reader names match visible labels (no empty accessible names).
- [ ] Escape closes any modal/overlay path present in the fixture (if applicable).

Reviewer: ____________________  Date: __________  Result: pass / fail
Notes:
