# Refresh postchecks distinguish outages from revocation (ID 129)

The Identity HTTP refresh endpoint only returns rotated credentials after
Supabase verifies the new bearer and the session store confirms that the
same user and session remain active. Both read-only checks now have
deadlines: eight seconds for the provider verification and four for
session inventory. A failed transport, timeout or unavailable store does
not release credentials and is a temporary 503 rather than being
reported as an expired or revoked session. A confirmed revoked session
still produces 401, and the successful response is unchanged.

The provider rotation transport also shares an eight-second deadline
across the pinned SDK's attempts and does not follow redirects. Once
the deadline elapses, no new provider request is sent. The SDK may
complete already scheduled local backoff, but the API reports a
temporary failure, even if the provider may already have rotated the
credential. There is no automatic replay after the deadline or after
a failed postcheck, and Identity does not release unverified tokens.

Reference-first: reviewed pinned MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` request timeout middleware
(`internal/api/middleware.go`, blob
`ee9590ea32b7cadc9f93179f346736f43a90e388`) and pinned Auth JS 2.71.1
`GoTrueClient.ts` getUser and refresh paths. Auth remains the authority
for the bearer and token rotation. No provider code was copied.

The actual HTTP route test checks success, provider network interruption,
a stalled inventory read with observed abort, explicit revocation, and
the exact number of rotation calls. Provider and state are synthetic.


The deadline test observes cancellation of a stalled rotation transport
and ensures another call after that deadline does not reach the provider.
The HTTP fixture also verifies an upstream 408 remains an unavailable
response with no credential output or read-only postcheck.

An explicit provider 429 now remains a generic rate-limit outcome rather
than becoming session expiry. The same distinction applies to password
proof for password changes, account deletion, and unlinking. Those routes
do not perform mutations after throttled proof, and reference password
change displays a retry-later message without provider details.
