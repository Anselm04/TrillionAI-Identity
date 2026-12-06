# Confirm browser recovery review results

The reference review screen binds requests to the original Identity session
and remounts when that session changes. The review queue checks row shape
and cursor advance before showing cases. Assessment and inventory remain
read-only; actions report success only on their existing exact server
status and response fields.

This follows the implemented routes and projection in
`backend/src/server.ts` and `backend/src/mfa-recovery-queue.ts`. The database
still authorizes each operation, including existing independent review,
owner and factor-reset rules. No provider or recovery authority changes.
