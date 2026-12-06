# US07 review

## Fix-branch review (6 Dec 2026)

Scope: uncommitted changes on `fix/us07-review` (worktree `wt/us07`), checked against `Sprint2_API_Contract.md` v1.7 §3.3, §4, §9.1–9.9, §12.3–12.4, §13 and `US16_API_CONTRACT.md` §6.3.

**Verdict: PASS WITH CHANGES** (no blockers; one race to close before merge).

Checks run: backend lint clean, unit tests 242/242. Frontend `tsc --noEmit` clean, `npm test` 61/61 (now includes `lib/equipment.test.mjs`), lint 0 errors (2 old warnings in `user-management-dashboard.tsx`). The e2e suites and `next build` were not run here (lead reports e2e 131/131 and the build OK). `schema.prisma` changes formatting and comments only, so no migration is needed.

Verified correct:
- **Messages and codes:** every success message and error code/message matches §13. `IN_USE` → 400 `STATUS_NOT_ALLOWED`, checked before any database access.
- **Same-status no-op:** returns 200 "Equipment already has this status." and writes no history row.
- **Assignment history:** wrapped in `{ data }`.
- **Assign:** a project not owned, archived or missing → 400 `INVALID_PROJECT`. The conditional `updateMany` plus partial-unique P2002 → 409 `EQUIPMENT_NOT_AVAILABLE` (covered by the simultaneous-assign and stale-read e2e tests).
- **Response shape:** `projectOwnerId` and `returnedByName` are present; summary `items` counts records while the other figures add up units.
- **Other routes:** with the cross-PM check on edit and status, no other route lets another PM touch an `IN_USE` item. Assign needs `AVAILABLE`. A type can be deleted only when unused. History routes are read-only. Cost requires the owner PM.
- **Dashboard `equipmentUsage`:** inventory counts records with decommissioned excluded, so `total = available + inUse + maintenance`. `myProjects` covers projects the PM owns that are not archived, including `ON_HOLD` and `COMPLETED`. `overdue` means before today; `dueSoon` runs from today to today + 7 inclusive and excludes overdue. Sort and the cap of 5 match. Today comes from APP_TIMEZONE. Only the PM gets the section.
- **Frontend split:** every action is still wired: assign, assignment history, status history, status/return/restore, edit, create, the type manager, filters and the decommissioned show/hide. Success and error banners and the per-dialog errors survive. The dialog stack (form → type manager) gives keyboard control to the top dialog only. Locked actions are disabled with a reason. Currency shows as RM via en-MY.

| Severity | File:line | Issue | Concrete fix |
|---|---|---|---|
| MAJOR | `backend/app/src/equipment/equipment.service.ts:174-208` | `update()` reads the item outside any transaction, runs the cross-PM and `EQUIPMENT_ASSIGNED` checks on that read, then calls an unconditional `equipment.update`. If another PM assigns the item between the read and the write, the edit still lands. A non-owner PM can then change an `IN_USE` lot, or `quantity`/`unitCost` can change on an assigned lot (this alters project cost, breaking §3.3 and §9.3). | Do the read and the write in one `$transaction`. Write with `updateMany({ where: { id, status: current.status, updatedAt: current.updatedAt } })`; on `count === 0` return 409 `EQUIPMENT_STATUS_CHANGED`, then re-read with the include. |
| MINOR | `backend/app/src/equipment/equipment.service.ts:374-382` | The return step closes any open assignment (`where: { equipmentId, returnedAt: null }`), not the one checked against the cross-PM rule. A fast return-then-reassign (A → B) between the read and the write would close the new project's assignment. | Use `where: { id: current.assignments[0].id, returnedAt: null }`. |
| MINOR | `backend/app/test/equipment.e2e-spec.ts:560-603, 627-660` | Several contract codes are never asserted: 409 `EQUIPMENT_ASSIGNED` (owner changes `quantity` while `IN_USE`), 400 `EQUIPMENT_TYPE_NOT_FOUND`, the codes and messages for `EQUIPMENT_TYPE_EXISTS` and `EQUIPMENT_TYPE_IN_USE` (only the status is checked), 409 `INVALID_EQUIPMENT_STATUS_TRANSITION` (DECOMMISSIONED → MAINTENANCE), the type-create message, and a non-owner PM getting 404 on `/equipment/projects/:id/cost`. | Add these cases with `expectError(...)`. They are cheap and lock the §13 catalogue. |
| MINOR | `frontend/app/components/equipment/equipment-row-actions.tsx:195-198` | A menu item closes the menu and opens a dialog in the same render, so the clicked item is gone before `useModalA11y` saves the focused element. `previouslyFocused` becomes `<body>`, and focus is lost when any dialog opened from the overflow menu closes (every table row, and cards below lg). | Call `triggerRef.current?.focus()` before `action.onClick()`, so the "More actions" button gets focus back. |
| MINOR | `frontend/app/hooks/use-modal-a11y.ts:51-55` | The first focusable element is the × close button, so keyboard users land on Close and not the first field in the form, assign and status dialogs. | Prefer the first `input, select, textarea` that is not disabled, and fall back to the first focusable element. |
| MINOR | `frontend/app/components/equipment/equipment-dashboard.tsx:205-218` | When assign fails with 409 `EQUIPMENT_NOT_AVAILABLE` (another PM won the race), the list keeps the stale row as Available, and retrying fails the same way. | Call `reload()` in the catch when `error.status === 409`. |

Before merge: fix the MAJOR row and re-run `npm run test:e2e` in `backend/app`.
