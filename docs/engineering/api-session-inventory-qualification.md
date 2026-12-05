# Identity API session inventory and revocation (requirement 46)

On 3 December 2026, ran the actual Identity API from
`596c657bc911b2f54b0006723ab39892c403a703` with real Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT; commercial reference
in AGENTS.md), PostgreSQL `16.16`, and unmodified
[PostgREST 16.6](https://github.com/PostgREST/postgrest/releases/tag/v16.6)
(`03035347ea72e32ae6ce44ca80765c16ca91631d`). Reviewed provider
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
and `internal/models/sessions.go` blob
`73211613e5be4436fa4ab8b2fb690f19021f8f60`. The test gateway only forwards
the usual Auth and REST path prefixes. The separate, ephemeral PostgREST
login can assume the fixture's anonymous and service roles, not the
database owner. No runtime or migration code was changed.

All four existing Identity migrations for this slice ran against the
disposable Auth database: core (`887a96b477b4f8092b80c912a58e497d011f5118`),
session inventory (`048ecb632f9e2799612ddbeb4d8de78524de39ca`), session
hardening (`762fc8db301bfbe44bc79eeeb6b4ea060ad0207b`), and audited
revocation (`2ac9f8568b5bc6a9ec71a91c2b0448d553e562a2`).

- The API listed the caller's own sessions, marking exactly one current
  session. The anonymous database role could not call the inventory RPC.
- The API denied revocation of another account's session. It revoked the
  intended same-account session, which was then absent from inventory,
  denied access to the Identity API, and unable to refresh with Auth.
- The other account retained its session. PostgreSQL exposed exactly one
  audit event for the successful revocation and none for the denied one.
  Transaction rollback on audit failure is covered by the existing SQL
  qualification, not this replay.

Use the [pinned local setup](email-change-qualification.md), build
`npm run build --prefix backend`, set absolute `POSTGREST_BIN` to v16.6
and `PSQL_BIN` to a PostgreSQL client (tested with psql 17.12), and run
`bash scripts/qualify-email-change-loopback.sh --include-api-sessions`.
Only synthetic accounts and locally generated fixture credentials are used.
This tests the actual API, provider, REST layer and database on loopback,
not production gateway policy, live devices, or existing JWT behavior in
other products.

## Optional private session details

With `IDENTITY_SESSION_INVENTORY_METADATA` enabled after installing the
migration, the reference inventory can distinguish an account session
from a connected application and show the provider-recorded last refresh
when present. The label does not identify an application or establish a
trusted device. A refresh timestamp is not a last-used or location claim.
The API projects only approved fields and checks that exactly one current
row matches the authenticated session. IP addresses, user-agent strings
and OAuth client identifiers are never returned.

Run `bash scripts/qualify-email-change-loopback.sh --qualify-api-session-metadata`
to exercise exact output fields, caller scope and an actual provider
refresh using only synthetic accounts. The default inventory is separately
checked with the existing fixture. Hosting, signed devices and production
activation remain open.
