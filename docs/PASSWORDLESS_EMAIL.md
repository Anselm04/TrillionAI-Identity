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
