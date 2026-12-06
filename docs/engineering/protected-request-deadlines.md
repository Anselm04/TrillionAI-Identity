# Protected routes distinguish provider outages from rejected sessions

Identity's protected routes verify the bearer with Supabase, then read its
active session and the user's Identity role. Each of those read-only
dependencies has a deadline: eight seconds for Auth and four seconds for
each database lookup. Neither an outage nor a timed-out lookup grants
access; both produce a generic temporary-unavailable response rather than
pretending the provider rejected an otherwise unverified bearer. Auth
throttling remains a separate 429. Definitively rejected or revoked
sessions still return 401. The existing MFA, role, and verified-contact
checks are unchanged.

Reference-first: checked the pinned MIT GoTrue request context deadline
(`de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/middleware.go` blob
`ee9590ea32b7cadc9f93179f346736f43a90e388`) and the locked Auth JS bearer
verification transport. Identity applies its own read deadlines and keeps
the same authorization decisions. No upstream code was copied.

The HTTP route fixture exercises a valid request, provider interruption
and rate limit, a rejected bearer, a confirmed revoked session, and an
actually aborted role lookup. It verifies downstream authorization reads
are not invoked after earlier failures. This does not establish hosted
service performance or change guard configuration in another product.

## Disposable provider verification

The `--qualify-api-readiness` mode also opens an actual synthetic
customer session using the pinned Auth instance, disposable PostgreSQL,
PostgREST and local mail. The fixture proxy interrupts Auth's bearer
verification, the active-session RPC, and the role read separately.
During each interruption the protected account endpoint returns only
the appropriate unavailable response, with no account data. Restoring
the dependency makes the same existing customer session usable, without
signing in again or granting a higher role.

This complements the deterministic timeout/cancellation fixture; it
uses no hosted services, production accounts or provider credentials.
