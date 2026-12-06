# Verify the browser application registry receipts

An ambiguous success previously let the browser report that an application
was registered, or refresh a revocation as though it were complete. The
reference view now requires the existing 201 receipt to match the exact
requested label, client type and canonical callback list. Revocation
requires the established 204 receipt. It guards the organisation choice and
private registry page shape, clears stale output on unverified outcomes,
and always binds requests to the captured account session. It does not
retry a mutation or claim provider provisioning from a local registry entry.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/models/oauth_client.go` blob
`1e34c187959509fc33069f2ca247f64d9e7c300c` distinguishes confidential and
public clients and validates metadata. Identity reuses its own registered
callback contract in `backend/src/developer-client.ts`; no upstream code
was copied. The backend, tenant scope and registered provider remain the
authority. No live client was registered or revoked.

The synthetic mounted browser reproduced the missing warning on a
mismatched creation receipt. The fixed fixture denied that reply and an
ambiguous revocation, then accepted the expected 201 and 204 responses.
Pinned Node typecheck, 136 web tests and offline build passed.
