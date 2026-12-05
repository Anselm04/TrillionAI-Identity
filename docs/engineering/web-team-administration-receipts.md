# Confirm browser team administration responses

The reference team administration screen submits from its captured Identity
session and clears team state when that session changes. It validates the
existing organisation and ordered member response fields before rendering
controls. A create receipt must confirm the requested name and owner role
with HTTP 201; a membership change must confirm HTTP 204. An uncertain
response does not trigger an automatic retry or display success.

This reuses the same scoped operation helper as the browser developer
registry. The exact contracts are the existing organisation routes in
`backend/src/server.ts` and member projection in
`backend/src/tenant-page-projection.ts`. State changes remain authorized by
the server and database. No new permissions, endpoints, or provider changes
are introduced.
