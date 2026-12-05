# Optional owner waitlist decisions (ID 10)

The API requires both `IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW` and
`IDENTITY_OWNER_SIGNUP_WAITLIST_DECISION`; both default off. The database
also requires the existing waitlist and signup-admission gates. The route
requires fresh owner TOTP and exact action confirmation. The database
rechecks the current owner role, first-party AAL2 session and recovery hold.

Approval preauthorizes one exact address to attempt signup within 24 hours;
it neither creates an account nor delivers mail. Existing independent active
or scheduled approvals are not extended or replaced. Domain restrictions
and the provider email verification still apply. Decline closes the
waitlist request without touching independent approvals. An expired request
cannot be decided. A later rejoin receives a new opaque request ID.

The decision and its required audit event commit together. The event
records the owner and action without contact data. The queue no longer
returns reviewed requests. The API never retries an uncertain write or
claims success without the matching database acknowledgement.

Reference-first: Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/identity.go`
(`40136a8fbbb90451eca9acf14aaa51264d3b80da`) and `internal/api/signup.go`
(`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`) informed transactional
audit and provider signup separation; no upstream code was copied.

Synthetic HTTP and disposable PostgreSQL cover permission checks,
confirmation, stale IDs, domain policy, mandatory audit rollback,
and unchanged account creation. Operator UI, native intake and installed
acceptance remain open; nothing was activated.
