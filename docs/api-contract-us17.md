# US17 Delay Logging API

The authoritative contract is `Sprint2_API_Contract.md` **v1.7**, kept outside the repository with the other sprint documents:

- §4 permission matrix
- §11.1 log a delay: project PM only
- §11.2 delay history: project members
- §11.3 delay analytics: project members
- §11.4 CSV export: project PM only
- §11.5 names stored on records
- §12.5 delay DTO
- §13 messages and error codes

## Repository notes

- Migration `backend/app/prisma/migrations/20261205120000_us17_project_delay_logs/` creates `project_delay_logs`.
  - Category and target type are Postgres enums.
  - `targetDateAtLog` stores the target's date at the time of logging.
  - Entries cannot be changed or deleted after they are written, so US11 can analyse them.
- Analytics months are calculated in `APP_TIMEZONE` (`Asia/Kuala_Lumpur`).
