# Owner API authorization (requirements 71 and 133)

On 3 December 2026, qualified the existing read-only owner guard from `b6b3453b13e0e21dfa711ad8285cba288ce5e696` using the
[disposable Auth, PostgREST, and PostgreSQL stack](api-session-inventory-qualification.md).
Inspected Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`
(commercial reference in AGENTS.md), bearer handling in
`internal/api/auth.go` blob `c9840bf9a30eb8215ea3fb48ffe74e60062f7612`
and the MFA verification path in `internal/api/mfa.go` blob
`ff1264c21aed0d227227ed72fc86e4b3c998f87d`. No provider or application
runtime implementation was copied or modified.

The actual Identity `GET /owner/ping` endpoint denied an unauthenticated
call and denied the synthetic owner at AAL1. After real Auth verified
that same account's current TOTP, it allowed the owner call. A separate
customer who completed the same provider-verified MFA still received
`403 forbidden`; step-up did not confer an owner role.

Run `bash scripts/qualify-email-change-loopback.sh --include-api-owner-stepup`
using the session-inventory setup. The owner row and both synthetic
authenticators are created only in the disposable test stack and removed
with it. The stale-TOTP cutoff remains covered by separate HTTP and unit
fixtures. This replay did not create any real owner role, recovery authority,
deployment, or hosted/signed-device acceptance, and did not exercise a
privileged mutation.

## Owner-initiated customer session revocation (106)

Reinspected Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/logout.go` blob `310b7c0d60688fff3d62ca73b2c71b616c88b882`
and `internal/models/sessions.go` blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`
for the session boundary (license and commercial evidence above and in
AGENTS.md). No upstream or Identity runtime code changes.

With the pinned disposable session-inventory setup, run
`bash scripts/qualify-email-change-loopback.sh --include-api-owner-revoke`.
The actual Identity route denies the owner without MFA and a customer with
fresh MFA, and cannot be used on the owner. Fresh TOTP on the owner lets
the selected customer's two sessions be revoked: both provider refreshes
fail, another customer still refreshes, the owner stays signed in, and the
single audit event names the exact actor and subject. This test exercises
neither assisted email delivery nor lost-factor recovery, and no real
account or linked product was affected.
