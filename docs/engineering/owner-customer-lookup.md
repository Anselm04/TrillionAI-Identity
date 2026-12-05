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

## Optional web owner console

The web build flag `VITE_IDENTITY_OWNER_CUSTOMER_LOOKUP` is also false by
default. Set it only for an approved operator environment with the backend
gate and migration ready. The panel renders only for the matching owner
profile in an AAL2 session. This is a display condition, not authorization:
fresh MFA and all server-side checks remain mandatory per request.

The form sends a single explicit selector and clears it immediately. It does
not store search inputs, list customers, auto-run a lookup, or take account
actions. It displays only the returned, validated UUID and suppresses stale
results when the signed-in session changes. The operator can clear the result.

Reference-first: GitHub's MIT [Primer React FormControl](https://github.com/primer/react/blob/f71dce4869dedf4cb8460ed2fa8e18edc0604198/packages/react/src/FormControl/FormControl.tsx),
revision `f71dce4869dedf4cb8460ed2fa8e18edc0604198` and blob
`2b4b597e865841b7ef61ec3a57830310638c529f`, separates visible labels,
associated hints and validation. Identity uses native controls and an
announced status, without copying source or adding a dependency.
Baseline: `1fc54e222a596b33ceb222db6fc4b4973f9f80b7`. The mounted
`web/scripts/qualify-owner-lookup-console.mjs` synthetic browser fixture
checks keyboard submit, response validation and session-switch cleanup.
No live operator environment or installed product was qualified.

## Disposable Auth and database qualification

With the repository's pinned loopback binaries, build the backend and run
`bash scripts/qualify-email-change-loopback.sh --include-api-owner-lookup`.
This mode installs the normal audit-subject migration before the lookup
function, starts the actual Identity HTTP API and uses the local Supabase
Auth, PostgREST, PostgreSQL and mailbox fixture. All accounts and email
are synthetic. It proves that the owner needs provider-verified MFA,
customer MFA alone is insufficient, exact ID and verified-email lookups
return only the selected customer UUID, and no staff record is returned.
The database retains two attributed successful events and one neutral miss.
No sender, credentials, or database live outside the disposable environment.

Reference: the pinned Supabase Auth user, session and MFA contracts
(`de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT) and the exact provider
scope in the preceding engineering record are unchanged. This fixture does
not change Identity runtime or certify the installed operator environment.
