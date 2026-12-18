# Passwordless email initiation — numeric OTP source qualification

POST /auth/passwordless/email accepts only email; the existing local auth limiter applies. The server uses Supabase Auth with shouldCreateUser:false and a server-owned /verified callback. Provider delivery results (including unknown account, provider throttling and failures) are intentionally neutral HTTP 202 to avoid explicit account enumeration. The local limiter still returns 429. Timing differences and direct provider access require separate deployment testing; this is not a guarantee against enumeration.

Configure the Supabase magic-link email template to include the numeric Token variable for code redemption; verify delivery and provider throttling in authorized staging. Web and Flutter redeem using the existing provider verifyOtp/verifyOTP method, not a custom token issuer. Backend authorization and MFA requirements are unchanged. Magic-link redemption across the server-initiated flow and browser PKCE is NOT qualified; mobile deep links are not implemented by this PR. Do not enable or advertise magic links until separately verified. No live provider settings changed.

Reference inspected: Supabase apps/docs/content/guides/auth/auth-email-passwordless.mdx blob 11fd2e40322171e9a80a39a636164d5c042425cc; Apache-2.0 LICENSE blob 49ea124025275674563eeff03af0f653ca49fdc0. The guide distinguishes numeric OTP redemption from PKCE token-hash magic links. No upstream code copied. Exact SDK implementation path lookup failed; provider runtime behavior remains unverified.

Qualification: existing five-job offline CI on reconciled revision required; no live email or production deployment. The existing Flutter authenticated transport is preserved, including legitimate query-string pagination.

## Disposable end-to-end numeric code qualification (3 December 2026)

Identity baseline `b830613c50fd803b6799e36e33dcc5ac77892f6a`. Inspected
unmodified Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial reference in AGENTS.md): `internal/api/otp.go` blob
`5f12b0bbe368d12ceb0bc36f8d75963293302b49` routes email OTP, and
`internal/api/verify.go` blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`
validates it. No upstream code was copied or production code changed.

The qualification replay runs a fresh disposable Auth DB, local numeric
email template and Mailpit restricted to synthetic recipients, and uses the
actual compiled Identity API under its non-production local rate mode. It
verified neutral matching HTTP 202 responses for a confirmed account and an
unknown address, captured a code only for the existing mailbox, and redeemed
it with the same Supabase JS contract as the web view, producing a session
for the original confirmed principal. The request alone did not sign in
the fresh client. The harness does not print addresses or codes.

Use the pinned setup under [email-change qualification](engineering/email-change-qualification.md).
Install the backend lockfile, build with `npm run build --prefix backend`,
then add `--include-email-otp` to
`bash scripts/qualify-email-change-loopback.sh`. The synthetic template
binds only loopback and never replaces a hosted template. Both original
two-address email-change cases passed again. Hosted delivery, deployed
throttling, the rendered browser and signed mobile UI are still open; this
does not qualify magic-link redemption or enable any sign-in mode.

## Browser verification feedback (6, 129)

On baseline `cd6f00bee64866aaad6e75b7d39dc78dd50b0d80`, the
reference browser view treated returned provider throttling and outages as
invalid codes, and could clear the form even when no session was returned.
It now shows a wait message for throttling, an unavailable message on
provider or SDK failure, and the same generic rejection for unknown-account
and invalid/expired-code responses. It clears the form only when the SDK
returns a session. The existing provider owns verification, session
handling and rate limits. Initiation remains neutral and unchanged.

Inspected the locked MIT Supabase Auth JS 2.71.1 implementation
(commercial provider reference in AGENTS.md): `src/GoTrueClient.ts`
SHA-256 `facb89baaca4a4f37bc2618a18b08d0ca5bfbc295aaf87879a33cd3406f0e657`
for `verifyOtp`, and `src/lib/fetch.ts`
`6760c295d83ec439fbaa5897bcafa99f1ba64d83f0343ee7b3639ec85f93ff09`
for status and unavailability semantics. The pinned GoTrue source above
applies its verify rate limiter before processing the account
(`internal/api/api.go` blob `2c3541526509817525723ffb6a90f37f05d3ba5c`,
`internal/api/middleware.go` blob `ee9590ea32b7cadc9f93179f346736f43a90e388`).
Nothing was copied.

Targeted tests call the exact SDK with synthetic response fixtures. They
cover ordinary rejection, throttling, offline or failed verification,
sessionless responses and successful verification. These are not a hosted
provider or rendered-browser acceptance test.

## Passwordless customer registration (17 December 2026)

POST /auth/passwordless/register accepts an email and an optional CAPTCHA proof. It does not require a password or a mobile number. The existing local limiter and `permitAccountAttempt` email-delivery gate still apply. The server calls Supabase Auth `signInWithOtp` with `shouldCreateUser: true` and the server-owned `/verified` callback. POST /auth/passwordless/email is unchanged and still uses `shouldCreateUser: false`.

Duplicate provider outcomes `user_already_exists`, `email_exists`, `user_already_registered`, and `over_email_send_rate_limit` stay the same HTTP 202 acknowledgement and do not include a user id. Other provider failures stay 429 or 503. Bodies that include `role`, `isOwner`, `is_owner`, `app_metadata`, `aal`, `owner`, `user_metadata`, or `data` are rejected with `registration_privilege_rejected` and are not forwarded. Password registration on POST /auth/register is unchanged. Domain hooks, invite admission, and owner MFA stay on their existing provider and owner paths; this route does not assign a role.

Requesting the same endpoint again is the resend. Web (`EmailCodeRegistration`) and Flutter (signup “Register with an email code”) then redeem with the existing `verifyOtp` / `verifyOTP` type `email`. A non-numeric code is rejected locally. A second verification for the same address does not start while the first is in progress. Expired and reused codes stay a generic rejection and do not replace a session already accepted. The provider still owns issuance, expiry, and replay.

Tracked mail bodies, not installed configuration:

- `supabase/templates/signup-confirmation.html` keeps `{{ .ConfirmationURL }}` and also includes `{{ .Token }}`.
- `supabase/templates/passwordless-registration.html` includes both `{{ .Token }}` and `{{ .ConfirmationURL }}` for an operator who selects it.
- `supabase/templates/numeric-email-sign-in.html` stays the link-free numeric sign-in body. Do not replace it with the registration body unless that qualification is repeated. The existing numeric sign-in check requires a code and no links.

### SPF, DKIM, and DMARC

These records are configuration for the sending domain. This repository does not publish DNS and this change did not verify live mail authentication.

1. Choose the SMTP domain Supabase Auth will use. Do not point Identity at a shared product domain without the operator who controls that DNS.
2. SPF: publish one TXT record on that domain that authorizes only the SMTP hosts the operator actually uses. Do not add a second SPF record.
3. DKIM: enable the provider’s DKIM selector and publish the exact public key they display. Do not invent a selector or key.
4. DMARC: publish `_dmarc` for that domain, starting at `p=none` with a mailbox the operator reads, and tighten only after alignment is observed.
5. Apply the tracked templates in the matching Supabase Auth slots only after the current hosted templates are saved. Confirm both the numeric code and the existing confirmation link render before customers use them.

Live transactional delivery, delivery latency, and large-scale concurrent registration were not executed. See `docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md`.


## Establish a password for account deletion

A customer who registered with an email code can sign out, choose **Forgot
your password?**, and follow the verified recovery link to set a password.
After signing in again, the customer can use that password to authorize
a deletion request. Ownership, billing, product cleanup, and audit checks
still apply.

The disposable `--include-email-otp` runner now checks this path against the
pinned Auth provider. It confirms that the recovery link is issued for the
same account, establishes the first password through the existing recovery
flow, revokes the old sessions, and verifies the new password signs in the
original principal. Run `--include-passwordless-deletion-readiness` with the existing
[PostgREST fixture setup](engineering/api-account-deletion-qualification.md)
to check the recovered account's deletion readiness with synthetic host hooks.
The readiness request performs no deletion.

Reviewed Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT,
license blob `56e5196da51c5c380aaf322bba4bc853e8b68805`).
`internal/api/recover.go` (blob `7c967aaf009624b5479080292904650c3789806c`)
issues the recovery flow, `internal/api/verify.go`
(blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`) verifies provider proof, and
`internal/api/user.go` (blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`)
owns the password update. The React form uses the host's existing SDK
client for OTP verification. The host's Identity API remains responsible for
code requests. No upstream source was copied.
