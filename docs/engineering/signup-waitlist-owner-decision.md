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

## Integrated disposable qualification

`scripts/qualify-email-change-loopback.sh --include-api-owner-waitlist`
exercises the actual Identity API, pinned Supabase Auth, PostgREST,
PostgreSQL shared rate RPCs and loopback Mailpit. It verifies neutral
public intake, no admission or mail from requesting, and that an owner
without fresh TOTP or a customer with TOTP cannot decide. The owner
approves and declines two different requests exactly once; both are
attributed in the audit, and neither decision sends mail. Only the
approved address can attempt signup, which returns no session until
the provider confirms the same account through its email verification.

All accounts, database flags and inboxes are disposable and isolated.
This is not an installed policy, live email, signed-device, or
product-host acceptance result.
