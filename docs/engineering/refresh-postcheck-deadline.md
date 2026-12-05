# Refresh postchecks distinguish outages from revocation (ID 129)

The Identity HTTP refresh endpoint only returns rotated credentials after
Supabase verifies the new bearer and the session store confirms that the
same user and session remain active. Both read-only checks now have
deadlines: eight seconds for the provider verification and four for
session inventory. A failed transport, timeout or unavailable store does
not release credentials and is a temporary 503 rather than being
reported as an expired or revoked session. A confirmed revoked session
still produces 401, and the successful response is unchanged.

This does not change the SDK's own token rotation and retry policy.
If rotation succeeded remotely but the postcheck failed, Identity still
does not release unverified tokens or repeat rotation automatically.

Reference-first: reviewed pinned MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` request timeout middleware
(`internal/api/middleware.go`, blob
`ee9590ea32b7cadc9f93179f346736f43a90e388`) and pinned Auth JS 2.71.1
`GoTrueClient.ts` getUser and refresh paths. Auth remains the authority
for the bearer and token rotation. No provider code was copied.

The actual HTTP route test checks success, provider network interruption,
a stalled inventory read with observed abort, explicit revocation, and
the exact number of rotation calls. Provider and state are synthetic.
