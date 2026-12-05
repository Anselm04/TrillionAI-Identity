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

## Reference web owner verification during a session change

The reference page now binds the owner API confirmation to the login
session that started authenticator verification. If the page changes
accounts or signs out while the provider or API is responding, it
does not display a success for the replacement context. A successful
HTTP status alone does not count: the endpoint must confirm `ok: true`.

Reviewed the exact pinned Supabase Auth JS 2.71.1 `src/GoTrueClient.ts`
(SHA-256 `facb89baaca4a4f37bc2618a18b08d0ca5bfbc295aaf87879a33cd3406f0e657`,
MIT license SHA-256
`334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`).
Verification stores the provider session and emits a verification
event. Identity reuses the existing same-session API check so a
rotation in the same login can proceed. It does not use client
claims to grant authority. [Supabase commercial evidence](https://supabase.com/customers/shotgun)
documents a paying customer. No upstream code was copied.

The offline regression executes the actual page handler with
synthetic callbacks. It covers a successful same-session result,
context invalidation in both pending phases, and a malformed success
response. All four cases failed against the old handler. This
does not change the backend owner/MFA gate or prove a hosted/browser
or Flutter flow. The disposable backend proof above remains separate.

## Reference Flutter owner verification during a session change

The Flutter page now holds the initiating operation ticket and the
starting provider session across authenticator verification and the
owner API acknowledgement. It discards old results before clearing
the input or contacting the API, and again before reporting success.
The API continues to independently validate the current request and
the server continues to enforce the owner role and fresh MFA.

Reviewed the [lock-pinned gotrue 2.27.3 source archive](https://pub.dev/api/archives/gotrue-2.27.3.tar.gz)
(SHA-256 `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`).
Its `lib/src/gotrue_mfa_api.dart` SHA-256
`a6014a6eaf8878f1d2c73b630b57e1eb408f0ef07f8f7116c32d3eac19bf6b5e`
shows that successful verification saves upgraded credentials and emits
`mfaChallengeVerified`. The MIT license SHA-256 is
`334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`.
The [Supabase paying-customer evidence](https://supabase.com/customers/shotgun)
applies here as for the existing web reference. No provider source was
copied; normal token rotation in the same session remains permitted.

The pinned Flutter CI suite exercises controlled asynchronous cases for
an active or closed context, delayed provider or API response, and an
unconfirmed API result. These tests do not run a signed-device, hosted,
or mounted end-to-end owner login.

## Mounted browser owner confirmation

Run the pinned disposable browser and Auth stack with
`bash scripts/qualify-email-change-loopback.sh --include-mounted-owner-stepup`,
using the reviewed Playwright and Chrome binaries documented in the
[browser qualification](passkey-browser-qualification.md). This opt-in
fixture checks that an ordinary account with verified MFA has no owner
form. It then assigns an owner role only to the exact synthetic account
inside the disposable database, reloads the app, and completes a fresh
authenticator challenge through the existing private owner form. A final
HTTP 200 carrying exactly `{"ok":true}` and the success status in the
browser are required. The role-setup credential is never given to the
browser, and no privileged mutation is attempted through the mounted app.

This qualification does not create an owner, authenticator or approval
in a hosted project and does not establish signed-device acceptance.
