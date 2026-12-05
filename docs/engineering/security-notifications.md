# Existing provider security notices (ID-085)

The repository includes three opt-in Supabase Auth templates for
**password changed**, **verification method added** and **verification
method removed** notices. They contain
no clickable URLs, images, credentials, codes, tracking or forms. Customers
are directed to open their usual TrillionAI product themselves. Installing
these templates and enabling the matching provider events are separate
operator actions. Nothing in this repository merge sends a live message.

## What the disposable run covers

Run `bash scripts/qualify-email-change-loopback.sh --include-security-notifications`
with the [pinned local setup](email-change-qualification.md). Notifications
are enabled exclusively on the disposable Auth instance; mail is confined
to its loopback synthetic mailboxes. Tests verify:

- A pending TOTP factor does not send an authenticator-added notice. The
  corresponding verified factor produces one notice to that account.
- Removing a verified TOTP factor at AAL1 is refused and sends no removal
  notice. An authorized removal after verification with the backup factor
  sends one safe notice to the same account, and the backup stays enrolled.
- A rejected current-password proof in Identity sends no password notice.
- The previous administrative password update path did not produce the
  provider notice. Identity now uses the guarded original user's
  authenticated provider update, while retaining current-password proof,
  proof-session cleanup, global sign-out confirmation and audit.
- With both provider current-password and fresh-authentication settings
  enabled in the fixture, the original TOTP-verified Identity session
  produces one notice when changing the password. The same account's AAL1
  session and incorrect password proof produce none. A previous test
  qualified the provider's direct self-service path separately.
  Neither result qualifies direct administrator password mutation, SMTP
  reliability or hosted delivery.

Run `bash scripts/qualify-email-change-loopback.sh --include-recovery-notice`
separately. With the provider's current-password and fresh-authentication
settings enabled, the public web recovery helper uses the same-account
PKCE recovery session. Requesting a reset, a denied expired or already
used link, and a refused attempt to reuse the existing password produce
no security notice. A completed reset sends one separate password-changed
notice to the verified synthetic address, and the previous password and
session cannot be used. The reset request email is not the notice.
Neither fixture changes the delivery settings on a hosted provider.

Run `bash scripts/qualify-email-change-loopback.sh --include-assisted-recovery-notice`
separately with the built Identity backend. A fresh TOTP-verified owner can
authorize a recovery email for a verified customer, not reset their
password directly. Neither the owner's request, a passive callback view,
nor redemption alone sends a password-changed notice. When the customer
completes the reset, only the customer receives one safe notice and their
prior session cannot refresh. The owner stays signed in and one
authorization audit event identifies the owner and the customer. This is
not a direct administrator password mutation or the owner's independent
all-factor-loss recovery ceremony.

Do not enable hosted notifications solely on this evidence. The provider
sends these notices on a best-effort basis. Live delivery, any direct
administrator password mutation, suspicious-sign-in alerts, sender-domain
configuration and signed
product acceptance remain open. The password mutation sends the original
authorized access token, never a temporary lower-assurance proof token or an
admin credential. If the provider demands fresher authentication, Identity
does not fall back to an admin update: sign in again and repeat existing
authenticator verification first. A network failure or unexpected account
response is unconfirmed, not a prompt to repeat the mutation automatically.

## Reference-first

At Identity runtime baseline `e0415834a4033cfb34a2fa58f36461093ebddcc2`, inspected pinned Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT,
[commercial evidence](https://supabase.com/customers/shotgun)):

- [User update](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/user.go),
  blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`, sends the provider
  password notice from its authenticated self-service update.
- [Administrative update](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/admin.go),
  blob `b141ebee71ac438c46e4f8847f311701e497a13f`, is a different operation.
- [Factor verification](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/mfa.go),
  blob `ff1264c21aed0d227227ed72fc86e4b3c998f87d`, bounds the configured
  added-factor notification to verified enrollment and sends the configured
  removal notice only after the removal transaction succeeds.
- [Template selection](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/mailer/templatemailer/template.go),
  blob `a0de7f4f20b9884865c47560694d417ef78c3c7a`, chooses the corresponding
  operator template. No upstream template was copied.

For the recovery and removal checks, the destination baseline was
`fc60f5ce4426622421f08ef4812bbf82b1a7e4f2`. At the same pinned MIT provider
revision, inspected `internal/api/recover.go` (blob
`7c967aaf009624b5479080292904650c3789806c`), `internal/api/verify.go` (blob
`90708b9efd374de55dca7c11c6e0727f8bd12afd`), `internal/models/sessions.go`
(blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`), and the MIT license
(blob `56e5196da51c5c380aaf322bba4bc853e8b68805`). GoTrue alone owns the
one-time link, recovery-session password policy, and dispatch. Its opt-in
removal event covers both pending and verified factors, so the original
removal template intentionally does not claim the removed method was
verified. The fixture exercises verified TOTP removal only.

Owner-assisted proof was checked against the exact prior notice-fixture
candidate `8acb24a4c0d1777565953244648056ef02cbffce`. The pinned
`internal/api/recover.go` sends the recovery request email without a
password mutation; `internal/api/verify.go` handles token-hash verification
via the recovery method; `internal/api/user.go` sends the later, separate
password notice. Identity's fresh-owner gate and account-bound audit RPC
remain unchanged. This test adds neither a second authority nor an email
transport.
