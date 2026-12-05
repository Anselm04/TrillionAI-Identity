# User database restore qualification (ID 126)

Supabase Auth owns the account, verified contact, and login identity.
Identity's core migration refers to that provider account ID when storing
profile and global role records. The disposable check starts the pinned
provider against a loopback-only PostgreSQL database and provisions its
normal synthetic accounts through Auth. It creates two synthetic profile
records and a fixture owner binding, then creates a logical PostgreSQL
archive and restores it into a new database in the disposable cluster.

The restore check confirms that both verified accounts retain their
provider-owned login identities and profile links. It also checks the
owner binding, validated cascading account references, owner uniqueness,
row-level security, and privileges. Neither account rows nor archived
credentials are printed. The private temporary archive is removed with
the fixture. No configured provider is contacted.

Run `bash scripts/qualify-email-change-loopback.sh --qualify-user-database-restore`
with the existing pinned disposable tools plus `PG_DUMP_BIN` and
`PG_RESTORE_BIN` matching the server's major version. Verified with
PostgreSQL 16.16 server and PostgreSQL project 16.16 client tools.
[PostgreSQL's dump documentation](https://www.postgresql.org/docs/16/app-pgdump.html)
explains the version compatibility boundary.

This is a data and schema restore check, not a live disaster-recovery
drill. Hosted backup availability and retention, independently operated
restore, provider reattachment, and post-restore session and signing-key
policy remain separate.
