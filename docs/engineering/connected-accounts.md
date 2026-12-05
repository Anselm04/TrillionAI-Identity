# Read-only connected accounts (requirement 96)

Identity baseline `313ca490229ea885604beef354da684a7d7c995f`.
Inspected Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial evidence in AGENTS.md): authenticated endpoint
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`,
user field in `internal/models/user.go` blob
`661c206670d4d62f3092c513282b695faa7a1926`, and identity ownership/metadata
fields in `internal/models/identity.go` blob
`1f5ee5f853828e7dde741b308167b53c15d17f57`. The authenticated endpoint
checks the request audience and returns the current account. No upstream
code was copied. Reviewed installed Auth JS 2.71.1 and the lockfile-pinned
GoTrue 2.27.3 `getUser` and `UserIdentity` contract.

The web and Flutter SDKs read `getUser` with the captured session's
access token, check session continuity after the read, and require the
returned user and every listed identity to belong to that same user. They
project a bounded list into fixed categories: Email, Phone, Google, Apple,
Facebook, or Other provider. Only labels are shown; identity identifiers,
contact addresses and provider metadata are not passed to these views.
A failed, malformed or unverifiable response is unavailable, not an empty
list. An empty list is reported as no connections reported by the provider,
not as evidence that no sign-in method exists. Session replacement discards
the previous view. No new account linking, unlinking, social sign-in
configuration, or external provider provisioning is included.

Five deterministic web SDK tests were first observed failing on the
unchanged baseline and then passed after implementation, including
same-session token rotation, account replacement during fetch, missing or
oversized data, identity ownership, and sanitized provider failures. The
web build and type check passed. Native SDK HTTP fixture and widget coverage
are included in the Flutter validation job. This is read-only source and
offline qualification, not acceptance against linked Google or Apple
identities in a hosted application, nor signed Android or iOS acceptance.

## Opt-in social account linking

Embedded web and Flutter clients can provide a separate HTTPS
`accountLinkUrl` and use `startSocialAccountLink`. The selected social
provider must be explicitly enabled in the same host configuration.
The client checks the same active session before and after starting the
provider flow and requires AAL2. It returns an HTTPS authorization URL
and the originating account ID for the host's flow state. The host must
use its existing provider callback handling and verify the callback
account against that bound ID before displaying any account information.
Do not enable the provider's global manual-linking setting until the
configured environment's direct-provider assurance boundary and
identity-conflict behavior have been qualified.

Inspected MIT-licensed Supabase Auth at
`0725a1d90cd9fbbb2a26f3baf18afd400a436f66`,
`internal/api/identity.go` and `internal/api/external.go`. The provider
binds the requested link to an authenticated target and controls OAuth
authorization, account collisions and audit. The locked Auth JS
`GoTrueClient.ts` and Dart `gotrue_client.dart` use that provider
authorization route. The Identity fixtures cover opt-in, assurance,
account continuity and callback binding. The provider's manual-linking
activation and safe unlinking are distinct acceptance items.

## Removing a secondary social identity

When the provider configuration has passed its independent checks,
`IDENTITY_SOCIAL_UNLINK=true` exposes
`DELETE /account/connected-identities/:id`. Pass the provider identity UUID
for a supported social connection and the account's `current_password`
in the JSON body. Include a fresh `captchaToken` if the host asks for one.
The route needs a verified email, a TOTP-authenticated session and a
retained email identity. It checks the password using that same primary
email, immediately closes the temporary proof session and delegates
removal to the provider's audited endpoint. The host should present this
as a destructive account action.

Success requires confirmed global session revocation. If the unlink
response or revocation is unconfirmed, inspect the account state after
re-authentication before offering a retry. The provider owns the
atomic identity mutation. Qualify concurrent interactions with
direct-provider unlink and email changes on the deployed project before
activation. The Identity path cannot unlink an email or phone identity.

An accepted provider response alone is not reported as completion. Before
revoking sessions, Identity reads the provider account again and requires
the exact removed identity to be absent and the original verified email
and matching email identity to remain. If the account state cannot be
confirmed, it still attempts global sign-out, records an unconfirmed
result, and requires a fresh sign-in and account review before any retry.

Reference: pinned Supabase Auth MIT source at
`de07a71a7245e11076c5cc385afd6cd55b71ef76`: `internal/api/identity.go`
(`40136a8fbbb90451eca9acf14aaa51264d3b80da`) owns credential membership;
`internal/api/user.go` (`f96b174ef7fcc1df90660aed9eb7ada6858840f8`) and
`internal/models/identity.go` (`1f5ee5f853828e7dde741b308167b53c15d17f57`)
define the authenticated account and provider identity ID response;
`internal/api/logout.go` (`310b7c0d60688fff3d62ca73b2c71b616c88b882`)
defines transaction-backed logout. The original change is based on
`f24f03169085bf991c791170b8e8f175eb45471e`. Synthetic HTTP tests check both
unconfirmed removal responses and session revocation. The post-check
does not make two provider calls atomic or establish production MFA
enforcement, which remains a separate prerequisite for activation.

### Disposable provider qualification (ID 111)

`scripts/qualify-email-change-loopback.sh --qualify-api-social-unlink`
runs the actual Identity API, pinned Auth, PostgreSQL, PostgREST and local
mail. Two synthetic email accounts are confirmed via local mail. A
synthetic secondary link is seeded directly in the fixture database to
exercise removal without contacting a social provider. The provider's
manual-linking flag and Identity's removal flag are enabled only in this
isolated run.

Password-only, wrong password, primary-email removal, and selection of
the other account's link were denied. The verified TOTP session removed
only the intended link. Old access and refresh stopped; a new password
sign-in to the same account still worked with its original email identity.
The peer account and its link remained unchanged, and both provider and
Identity audit records were present. This verifies the local removal
boundary, not real social linking, hosted activation, or concurrent
direct-provider changes.

## Verified callback for embedded web and Flutter

Use `prepareSocialAccountLink` instead of the initiation-only compatibility
method when the host wants a verified outcome. It requires a dedicated callback,
the originating MFA session and a fresh provider read showing that the
selected provider is not already attached. The returned attempt holds only
the provider, originating account ID and expiry. Keep one pending attempt
in host-controlled state for the signed-in user; consume and discard it
on callback, cancellation or expiry. Do not retain any authorization code,
token or provider metadata there.

After Supabase successfully handles its normal PKCE exchange, pass the
original callback URL, pending attempt and the successful SDK session to
`confirmSocialAccountLink`. Do not call it based on the URL alone. Identity
checks the exact configured destination, the attempt age, the same active
account and session, and freshly observed provider membership. It never
exchanges or returns tokens. Failure means no link is confirmed; do not
auto-retry. This checks observable client state; it is neither a provider
authorization control nor an audit proof of which callback caused the link.

Reference-first: MIT Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`
`internal/api/identity.go` (`40136a8fbbb90451eca9acf14aaa51264d3b80da`)
and `internal/api/external.go` (`d1ddd9e492505f29e349c7440ebaef54e4bbb702`)
bind the authenticated target and provider identity in a transaction.
`internal/api/verify.go` (`90708b9efd374de55dca7c11c6e0727f8bd12afd`)
shows the PKCE code return format. Identity adapts the account continuity
pattern without copying source or duplicating the verifier. Baseline:
`c3ce67ed708d67fb304806b56d485fcc481cde06`. Web and Flutter fixtures test
the observed account boundary; configured-provider MFA, callback and
collision acceptance remain separate. No hosted configuration is changed.

The offline unlink contract additionally checks provider outage during
password proof and requires confirmed temporary-session sign-out before
removal. Unlink completion still depends on checking the remaining
fallback identity and confirming sign-out of prior sessions.

### Bound the reference views' wait

After eight seconds without a confirmed read, the web and Flutter
connected-account views show unavailable and offer an explicit retry.
They do not automatically retry, treat timeout as an empty list, or
display a late result. The provider SDK's read is not cancelled by this
UI deadline. The account, token and projection checks are unchanged.

Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
still owns the authenticated provider lookup. This is a reference-UI
wait bound, not a provider transport or authorization change.
