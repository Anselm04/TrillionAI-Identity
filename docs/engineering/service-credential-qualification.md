# Identity service credential rotation

This is the existing Identity-only opaque API key, not a Supabase project key,
OAuth client secret, JWT signer, product entitlement or end-user session.

## Operator sequence

1. As the existing authorised tenant operator, issue a replacement for the same
   confidential client. Capture the one-time secret directly into the approved
   consumer secret store. Never paste it into chat, source, tickets, or logs.
2. Verify that the replacement introspects with the intended organisation,
   client and read scope. Switch the approved consumer and confirm it works
   before retiring the old credential. During this bounded cutover both keys
   remain valid; if the old secret is suspected exposed, revoke it immediately
   instead of preserving overlap.
3. Revoke the original credential, confirm introspection rejects it, and check
   the audit. Revoking the parent client invalidates its remaining credentials.
   Older credentials already have explicit expiry; issue the replacement before
   that cutoff. A lost one-time response is not recoverable from the listing.

## Evidence and boundaries

Reference inspected: Supabase Auth commit
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT; established provider, commercial
evidence in [AGENTS.md](../../AGENTS.md)). `internal/models/oauth_client.go`
(blob `1e34c187959509fc33069f2ca247f64d9e7c300c`) hides the stored hash and separates
public and confidential clients; `internal/api/oauthserver/client_auth.go`
(blob `a911d983ac2128c845668d2681885b5acf37515c`) enforces the distinction at use.
Identity's existing implementation uses independent high-entropy opaque keys
and its own database registry. No copied provider code or change to runtime
credential policy.

With the backend built and reviewed local binaries as described by
[scripts/qualify-email-change-loopback.sh](../../scripts/qualify-email-change-loopback.sh),
run that script with `--include-service-credentials`. The fixture uses real
disposable PostgreSQL, Supabase Auth, PostgREST and Identity. Synthetic verified
owners register local clients and verify one-time non-cacheable issuance,
metadata without the secret or digest, public-client and cross-tenant denials,
the two-key cutover, rejection after revocation, client revocation, and attributed
audit actions. No real keys, workloads or external provider configuration are
changed. Production vault, project-secret and signer rollover, consumer cutover,
and entitlement installation are not qualified by this fixture.
