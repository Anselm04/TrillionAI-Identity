# Standard password recovery qualification (requirements 58 and 45)

A disposable Supabase Auth replay at Identity baseline `7d06e0a9859b3f1bdc7aa54a55f1d1391ce1f19f` exercised the existing Identity web SDK
and recovery helper for an ordinary synthetic account. Inspected Supabase
Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76` (commercial reference
in AGENTS.md): `internal/api/recover.go` blob
`7c967aaf009624b5479080292904650c3789806c` starts the provider recovery
flow; `internal/api/verify.go` blob
`90708b9efd374de55dca7c11c6e0727f8bd12afd` redeems it;
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
updates the password; and `internal/api/logout.go` blob
`310b7c0d60688fff3d62ca73b2c71b616c88b882` provides global sign-out.
No provider implementation was copied or modified.

The recovery request itself did not sign in the client. The provider's
message reached only the disposable capture service. Its link redirected
to the exact allowed loopback HTTPS reset route. The existing SDK
exchanged the provider code for the original account, and the existing
Identity recovery helper updated the password and signed out globally.
The recovery session cleared client-side, a pre-existing session could not
refresh, and only the new password signed in the same account.

To replay, use the [pinned local toolchain](email-change-qualification.md)
and `bash scripts/qualify-email-change-loopback.sh --include-password-recovery`.
The harness supplies the provider-issued recovery session from the code
exchange to the Identity helper. It does not test the browser's
`PASSWORD_RECOVERY` event, real SMTP, signed devices, expired links,
revocation of all already-issued access tokens, or a privileged account.
MFA and independent owner recovery were not modified. This evidence does
not imply that password recovery can replace a verified authenticator.

## Link lifetime and use-once boundary (18, 59)

Reinspected the pinned Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`: link verification and the
configured recovery mail TTL in `internal/api/verify.go`
(`90708b9efd374de55dca7c11c6e0727f8bd12afd`), issuance in
`internal/api/recover.go` (`7c967aaf009624b5479080292904650c3789806c`),
and mailer settings in `internal/conf/configuration.go`
(`b03468c98456022fdfa0127b476b1051377cce9b`).
MIT license blob `56e5196da51c5c380aaf322bba4bc853e8b68805`; commercial
reference in AGENTS.md. No provider code was copied.

With the pinned local tools, run
`bash scripts/qualify-email-change-loopback.sh --include-recovery-link-lifecycle`.
This opt-in disposable run applies a ten-second provider mail link lifetime.
It shows an unused recovery link past its configured lifetime reaches only
the exact HTTPS callback with no recovery credential and leaves the client
signed out. Separately, a fresh link succeeds for the verified account, a
second use returns no credential, and the first session can still complete
normal password recovery. This does not set provider policy or qualify any
hosted, browser-rendered or signed mobile callback.

## Owner-assisted customer email (101, 106)

Baseline `51129e23775b93dae31b84e9b5e6752201338236`. Reinspected
the pinned Supabase Auth MIT issuance and verification sources above,
`internal/mailer/templatemailer/templatemailer.go` blob
`72ef42c2606fd41d11a9f32f2c3f9691bf7f503b` for recovery template inputs,
and the existing [Identity email template contract](../RUN_AND_ACCEPTANCE.md).
This is an original test, not copied provider logic or a production setting.

With the same disposable binaries and built Identity backend, run
`bash scripts/qualify-email-change-loopback.sh --include-api-assisted-email`.
Run this separately from the full API suite: its requests share the real
loopback IP quota with other API cases in the same process.
A real local owner bearer with fresh provider-verified TOTP may request
assistance for a verified customer; the owner without step-up and ordinary
customer cannot, and the customer route cannot recover the owner. The
existing customer session still refreshes after authorization alone.

The local Mailpit message reaches only the verified synthetic inbox.
Identity's callback parser recognizes the fragment-only token at the exact
assisted HTTPS path. A passive HTTP visit does not establish a session or
consume the credential. Explicit SDK redemption opens the intended
customer's recovery session, the new password replaces the old one, the
owner remains signed in, and the audit records one authorization with the
exact actor and subject. This proves the configured disposable email and
SDK flow, not browser rendering, real SMTP delivery, mobile callback
behavior, or the distinct owner all-factor-loss recovery process.

The owner-assisted request uses bounded waits for the authorization and
audit RPC and for the provider email request. It does not follow a redirect
or repeat delivery automatically. A provider outage reports delivery as
unavailable, not successful. The selected verified address and reset
credentials remain absent from the API response.

## Mounted browser recovery

The reference web fixture exercises the normal reset from the visible
sign-in form. It requests mail without signing in, follows the actual
captured provider link to the exact loopback HTTPS `/reset` route, and
waits for the web SDK recovery event to mount the password form. The
callback leaves no query or fragment in navigation and the recovery
view does not mount the ordinary profile controls. Saving the new
password completes sign-out and returns the browser to sign-in. A
separate, earlier session cannot renew; the former password fails and
the replacement signs in the same synthetic account.

Run `bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link`
with the reviewed local Chromium, Playwright, and provider toolchain.
The browser blocks off-origin requests, uses a disposable inbox and
does not share the account used for magic-link testing because Auth
shares their per-account mail timer. This is reference browser evidence,
not hosted delivery, installed products, signed devices, already-issued
access-token invalidation, or owner recovery.

### Unavailable links in the reference browser

The pinned Auth implementation's `prepErrorRedirectURL` in
`internal/api/verify.go` (blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`)
may return the same PKCE denial code in the query and fragment. The
reference browser recognizes only a consistent `otp_expired` indication
on the exact standard reset route, without credentials or ambiguous
parameters. It clears provider URL details, displays fixed guidance to
request a fresh link, and does not show the password form. The denial is
only a UI state; it cannot create a browser session or grant access.
Valid standard callback handling and the assisted route are unchanged.

The mounted disposable provider returned this denial for a previously
used link. The browser showed the guidance and returned to sign-in.
Separate provider-only expiry evidence remains documented above.

### Neutral account email receipts

The supported web and Flutter password recovery and verification resend
forms display the same conditional guidance after normal responses,
not-found responses, and mail throttling. The provider still enforces
its cooldown. The forms do not retry automatically, claim a message was
sent, expose address-specific diagnostics, or hide a known service
failure. This prevents the fixed form text from making an eligible
address's cooldown distinguishable from ordinary request handling; it
does not assert that raw provider responses are equivalent.

The mounted browser fixture asserts the neutral receipt for a controlled
429 and then performs the real disposable-provider reset. Focused web
and Dart tests cover the status policy. No hosted SMTP or signed-device
acceptance is established.

### Flutter recovery sign-out retry

The reference Flutter app retains a recovery completion operation bound
to the original SDK recovery session. Once the provider acknowledges the
password change, the app clears both password fields. If global sign-out
is not confirmed, the next action retries only sign-out after checking
the same session. It does not write the password again or sign out a
replacement session discovered after the password write. The existing
one-shot SDK method remains available; hosts that need explicit retry
can retain the operation returned by `beginRecovery`.

Focused Dart tests cover one confirmed update across a temporary
sign-out failure, no sign-out after a lost session binding, and no
revocation after an unconfirmed update. This does not prove a hosted
provider outage, signed-device behavior, or invalidation of access
tokens already issued before sign-out.

### Browser recovery and resend deadlines

Reinspected the pinned MIT Auth provider's
`internal/api/recover.go` (blob `7c967aaf009624b5479080292904650c3789806c`)
and `internal/api/resend.go` (blob `22bac98ece6a6bf916b7bdda08b21479796ea20c`)
at `de07a71a7245e11076c5cc385afd6cd55b71ef76`. They own request
handling, mail policy and verification. The reference browser adds a
transport bound only to POST requests on the exact configured provider
recovery/resend paths. It rejects redirects, preserves caller
cancellation, and makes no retry. It does not choose the callback,
change PKCE state handling or imply that a timed-out request did not
send email. The form asks the user to check their inbox before retrying.

Offline tests exercise the actual pinned browser SDK against synthetic
stalled requests. Mounted disposable provider recovery still passes.
Hosted delivery and native-device acceptance are not certified.

### Flutter recovery and resend deadlines

The Flutter reference HTTP client applies its existing cancellable
request/body bound to direct provider recovery and verification resend
POSTs as well as the separately bounded password grant. The mail
deadline is tied to the exact configured provider and path; unrelated
auth requests, refresh and OTP calls still pass through unchanged.
Provider PKCE/callback and CAPTCHA handling are not replaced. A timeout
leaves delivery unconfirmed; the form asks the user to check their inbox
before trying again.

The pinned Flutter SDK regression uses a synthetic stalled response body
to verify cancellation, one request per action, and no resulting session.
This does not qualify hosted SMTP, signed-device callbacks, or release
environment behavior.

### Passwordless sign-in email link lifetime

The disposable harness now covers the passwordless sign-in email as
well as the signup and recovery link classes. Run
`bash scripts/qualify-email-change-loopback.sh --include-magic-link-lifecycle`
after building the local API. The fixture waits only for the configured
15-second disposable lifetime. It verifies that a previously consumed
link cannot issue another credential inside its lifetime, and that a
distinct verified synthetic account's unused expired link produces
no code, access or refresh token, or new session at its exact callback.

Reference-first: Supabase Auth MIT
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, `internal/api/verify.go`
blob `90708b9efd374de55dca7c11c6e0727f8bd12afd` checks the provider
send time and configured lifetime. The Identity provider remains
responsible for issuance and use-once semantics; no provider code was
copied, no runtime or compatibility settings changed. Baseline had
no disposable test mode for the unused magic-link expiry.

The new mode, `--include-signup-link-lifecycle` and
`--include-recovery-link-lifecycle` all passed against actual disposable
Auth and synthetic email. This does not attest any hosted expiry policy
or product/device rollout.
