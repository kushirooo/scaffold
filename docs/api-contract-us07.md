# US07 Equipment API

All endpoints require an authenticated Project Manager. Equipment records are
retained; status changes and assignments are recorded as history rather than
deleting inventory.

## Equipment inventory

- `GET /equipment?status=AVAILABLE&type=Power%20Tools` returns
  `{ data: { items, summary } }`. The summary always describes the whole
  inventory, even when the items are filtered. Quantity counts units; a row is
  an inventory lot whose units share a status and assignment.
- `POST /equipment` accepts `name`, catalog `type`, `location`, and optional
  `quantity` (default `1`) and `unitCost` (default `0`). New items start as
  `AVAILABLE`; the initial status is recorded in history.
- `PATCH /equipment/:equipmentId` updates those fields. Quantity and unit cost
  cannot change while the lot is assigned.
- `PATCH /equipment/:equipmentId/status` accepts `AVAILABLE`, `MAINTENANCE`,
  or `DECOMMISSIONED`, plus optional `notes`. `IN_USE` is set only by
  assignment. Setting a checked-out item to another status closes the active
  assignment and writes the return timestamp and Project Manager. A
  decommissioned item can only be restored to `AVAILABLE`.

Equipment responses include `quantity`, `unitCost`, `maintenanceNotes`, status,
the current assignment (if any), and a computed `isOverdue` flag. Overdue means
the expected return date is before the current date in `APP_TIMEZONE`.

## Equipment types

- `GET /equipment/types` returns `{ data: [{ id, name, usageCount }] }`.
- `POST /equipment/types` accepts `{ name }`; names are unique without regard
  to letter case.
- `DELETE /equipment/types/:typeId` succeeds only if no equipment uses the type.

## Assignments and history

- `POST /equipment/:equipmentId/assignments` accepts `projectId`, optional
  `checkoutDate` (defaults to today), and optional `expectedReturnDate`.
  The backend records the signed-in Project Manager as the checkout user and
  verifies that the project is active and owned by that manager.
- An equipment lot can have only one open assignment at a time. All units in
  the lot are assigned together, matching the current frontend's single
  `currentAssignment` field.
- `GET /equipment/:equipmentId/assignments` returns all assignment records,
  newest checkout first, including checkout and return users/timestamps.
- `GET /equipment/:equipmentId/status-history` returns status transitions with
  actor ID/name snapshot, timestamp, and notes. Actor names are snapshotted so
  removing a user does not erase history or block account deletion.
- `GET /equipment/projects/:projectId/cost` returns the number of units and
  `equipmentCost` for currently assigned lots in an active project owned by
  the caller. Cost is `quantity × unitCost`.

## Frontend integration gaps

The current frontend handoff does not send or display `quantity`, `unitCost`,
or maintenance notes, and its assignment history view does not request status
history. Those UI changes are still needed to exercise those backlog criteria
from the website. The API accepts the corresponding data where applicable.

## Database migration

`backend/app/prisma/migrations/20261204120000_us07_equipment_inventory/`
creates the equipment type catalog, inventory, assignment log, status history,
constraints, and indexes. Apply it through the team's normal migration workflow
after review; this implementation has not applied it to a database.
