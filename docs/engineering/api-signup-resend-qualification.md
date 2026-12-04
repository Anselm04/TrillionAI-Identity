# Registration, verification resend and duplicate handling (1, 16, 17, 21)

Baseline `1735923245cb112694584f3132d4ff9e24ac414a`.
Inspected pinned Supabase Auth MIT
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, signup
`internal/api/signup.go` (`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`),
resend `internal/api/resend.go` (`22bac98ece6a6bf916b7bdda08b21479796ea20c`),
and mail cooldown `internal/api/mail.go`
(`c29f62e18c4123e5860cf063dfe30149b21c2987`).
Commercial and license references are in AGENTS.md. No provider code copied.

Identity now keeps the verification resend response neutral when the
provider applies an address-specific mail cooldown. The provider still
enforces that cooldown. Identity's independent request limits and genuine
provider failures still retain their existing responses. A neutral response
acknowledges the request, not delivery.

With the [pinned disposable stack](api-session-inventory-qualification.md)
and a compiled backend, run
`bash scripts/qualify-email-change-loopback.sh --include-api-signup-resend`.
The actual API and Auth reject login while the synthetic account is
unverified, protect the resend cooldown without delivering an extra email,
send a fresh link only to its pending verified destination once eligible,
and then accept sign-in with the original credential. A duplicate signup
for the confirmed account returns neutral acceptance without replacing
its credential or principal. Hosted mail, rendered browser flow and
signed-device acceptance are not claimed.

## Uniform API credential denial (27)

Reviewed pinned MIT Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/token.go` blob `2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`
and MIT license blob `56e5196da51c5c380aaf322bba4bc853e8b68805`.
Commercial reference is recorded in AGENTS.md. The provider retains
password and email-verification authority. Identity's public API now
matches its embedded clients' generic sign-in denial: no credentials and
no account-state detail when verification is incomplete. Before this
change the API returned `email_not_confirmed` in that case. Rate limits,
service-unavailable replies, verified success, verification resend and
the required login audit remain unchanged. No provider code was copied.

The dedicated loopback HTTP regression failed before the change and passed
afterward. The existing account HTTP suite also passed. On the pinned
disposable provider, unverified sign-in was denied without credentials,
then ordinary verification and sign-in succeeded for the same account.
Resend cooldown and duplicate registration checks still passed. No live
provider, real inbox, runtime configuration, or deployment was used.

## Signup confirmation lifetime and single use (18)

On baseline `99d40f59570fdb722b4c7d6ad32383337d03a5d1`, the
disposable signup-link fixture uses the existing Identity web SDK with
PKCE and a 15-second mail link lifetime inside the disposable provider only.
The pinned MIT Supabase Auth revision above owns both checks:
`internal/api/verify.go` (blob
`90708b9efd374de55dca7c11c6e0727f8bd12afd`) checks the issue timestamp
against the provider mailer expiry. `internal/models/user.go` (blob
`661c206670d4d62f3092c513282b695faa7a1926`) clears the confirmation token
and verifies the principal in one transaction. No provider code was copied.

Run `bash scripts/qualify-email-change-loopback.sh --include-signup-link-lifecycle`
on the [pinned local stack](email-change-qualification.md). The expired,
unused link did not confirm the synthetic account or issue credentials.
A distinct unexpired link redirected only to the exact loopback HTTPS
verification route and exchanged for the enrolled account. A second use
before the configured lifetime elapsed returned no new credentials.
The fixture checks the rendered default provider message through local
capture; it does not qualify a hosted template, real email delivery,
rendered product callback, or signed device. Recovery-link expiry and
single use [are tested separately](password-recovery-qualification.md#link-lifetime-and-use-once-boundary-18-59).

## Flutter password sign-in when the provider cannot be reached

The lock-pinned [gotrue 2.27.3 package](https://pub.dev/api/archives/gotrue-2.27.3.tar.gz)
(SHA-256 `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`,
MIT license SHA-256 `334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`)
wraps a transport error as an `AuthRetryableFetchException` with no
HTTP status. See `lib/src/fetch.dart` SHA-256
`91f10515d02dd3187385b264af6df63319da164bf28cfca309475cd8cb7df1f8`.
Malformed responses can also lack a trustworthy status. Flutter
now says sign-in is temporarily unavailable rather than asking the
person to check their credentials when no rejection status exists.
The provider's ordinary 4xx responses stay neutral and 429 retains
specific wait guidance. No credential, token or backend change.
The [Supabase paying-customer reference](https://supabase.com/customers/shotgun)
documents commercial usage. No upstream code was copied.

The Flutter CI fixtures use the actual pinned client with mock transport:
connection error, service outage, invalid error payload, rate limit
and ordinary denied/ineligible credentials. Hosted-provider behavior
and signed-device acceptance remain separate.
