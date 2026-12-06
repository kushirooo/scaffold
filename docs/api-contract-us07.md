# US07 Equipment API

The authoritative contract is `Sprint2_API_Contract.md` **v1.7**, kept outside the repository with the other sprint documents:

- §3.3 equipment rules: overdue, type matching, quantity, who may change an `IN_USE` item, allowed status moves
- §4 permission matrix
- §9.1–9.9 routes: list, create, edit, assign, assignment history, status, type catalog, status history, project cost
- §12.3–12.4 equipment and assignment DTOs
- §13 messages and error codes

## Repository notes

- Migration `backend/app/prisma/migrations/20261204120000_us07_equipment_inventory/` creates the equipment tables. Two indexes exist only in its raw SQL:
  - a partial unique index, which allows one open assignment per item;
  - a unique index on `LOWER(name)` for equipment types.
- Default equipment types are not seeded. A PM creates them from the equipment page.
- PM dashboard: `GET /dashboard` returns `equipmentUsage`, as `US16_API_CONTRACT.md` §6.3 describes.
