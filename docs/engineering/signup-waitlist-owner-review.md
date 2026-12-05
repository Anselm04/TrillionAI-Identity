# Optional audited owner waitlist review (ID 10)

`IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW` is false by default. This backend
change exposes a read-only owner review page, not an admission action. The
existing server guard enforces a fresh provider-verified owner MFA session.
A private RPC rechecks the current owner role, first-party AAL2 session,
recovery hold and both database gates on every page.

Returns at most 25 unexpired items with opaque request IDs and contact
information collected for invite review. The cursor is request time and
ID, not contact data. The response is not cached. An audit event records
the owner’s page access and is required before any result; it does not
contain contact data or query values. No other role receives waitlist
entries. This route does not grant admission, send an email, update a
request, or bypass later provider verification.

Reference-first: Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/admin.go`
(`b141ebee71ac438c46e4f8847f311701e497a13f`) and
`internal/api/pagination.go` (`b8bccdde5253a7ef43af3f9ae47da692195dbe63`)
show the separation of privileged and bounded list operations. Identity
reuses its own scoped owner authorization and audit pattern, not the
provider's general account listing, and copies no upstream source.

Synthetic HTTP and disposable PostgreSQL check owner-versus-admin
isolation, MFA, limits, cursor order, expiry, malformed reply handling,
and audit failure. Approval workflow, operator UI and installed acceptance
remain open. Nothing was activated or deployed.
