# US17 Delay Logging API

The backend stores categorized delay causes as append-only project records. This
keeps the underlying data available for project reporting and future US11
analysis; this API does not invoke an AI service.

All routes require an authenticated session. Project managers must own the
active project to create delay logs, view analytics, or export a report.
Active project members may view delay history.

## Categories and targets

`category` must be one of:

- `RESOURCE_SHORTAGE`
- `SCOPE_CHANGE`
- `EXTERNAL_FACTOR`
- `TECHNICAL_ISSUE`
- `COMMUNICATION_DELAY`
- `OTHER`

`targetType` is `TASK` or `MILESTONE`. `targetId` must refer to an active task
or milestone in the same project. The task due date or milestone target date is
copied into `targetDateAtLog` when the reason is logged, preserving the date as
it was at the time of reporting.

## Log a delay

`POST /projects/:projectId/delays`

```json
{
  "targetType": "TASK",
  "targetId": "00000000-0000-4000-8000-000000000001",
  "category": "RESOURCE_SHORTAGE",
  "explanation": "The supplier delivered materials two days late."
}
```

Returns `{ "message": "...", "data": DelayLog }`. `data` includes `id`,
`projectId`, `targetType`, `targetId`, `category`, `explanation`,
`targetDateAtLog`, `loggedBy`, and `createdAt`.

## View delay history

`GET /projects/:projectId/delays`

Optional filters: `category`, `targetType`, and `targetId`. A `targetId` filter
requires `targetType`. Results are newest first and include `targetTitle` and
`loggedByName` for display. The shape is `{ "data": DelayHistoryItem[] }`.

## Project delay analytics

`GET /projects/:projectId/delays/analytics`

Returns the total number of records, counts by category, counts by target type,
and recurring category/target-type pairs (two or more records). US11 can query
the underlying history or these aggregates in Sprint 3.

## Export delay causes

`GET /projects/:projectId/delays/export`

Optional history filters are supported. Returns a UTF-8 CSV attachment with
category, target, explanation, target date snapshot, reporter, and log time.
User-authored cells are escaped to reduce spreadsheet formula-injection risk.
