# Exact, audited owner lookup (ID 103)

`IDENTITY_OWNER_CUSTOMER_LOOKUP` is false by default. When approved and
installed, `POST /owner/customers/lookup` accepts exactly one selector:
`customer_id` or a complete verified email. Use a JSON body rather than a
URL query and never log the selector. The response includes only a customer
UUID and cannot enumerate accounts or return privileged staff records.
Requests require fresh provider-backed TOTP as a global owner, not a
tenant-owner role. A tenant or staff lookup is not implemented by this route.

A service-only database function rechecks the current owner role, active
first-party AAL2 session and any owner recovery hold. Email lookup is exact
and restricted to verified non-SSO email addresses. No match or ambiguous
match returns no customer. The database records the actor and outcome with
the lookup, never the raw input; an audit error withholds the result. The
operator UI and its installed environment are separate acceptance work.

Reference-first: Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/admin.go` blob
`b141ebee71ac438c46e4f8847f311701e497a13f` separates privileged exact ID
lookup from listing; `internal/api/pagination.go` blob
`b8bccdde5253a7ef43af3f9ae47da692195dbe63` bounds listing. Identity does not
expose the provider listing or return a provider user object. Adapted the
existing Identity owner authorization and atomic audit pattern without
copying upstream code. Baseline: `a2fd78ca41a28e6a615afa003fcd83675370455c`.
The HTTP fixture uses a synthetic provider; disposable PostgreSQL tests
cover scope, revoked or invalid session boundaries and mandatory audit.
No hosted activation or database change was made.
