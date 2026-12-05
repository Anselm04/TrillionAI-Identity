# Existing provider security notices (ID-085)

The repository includes two opt-in Supabase Auth templates for the
**password changed** and **verification method added** notices. They contain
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
- A rejected current-password proof in Identity sends no password notice.
- **An Identity API password change currently does not send this provider
  notice.** It delegates password replacement to the provider admin route,
  then handles session revocation and audit separately.
- The provider's authenticated self-service password update on the same
  fixture produces one notice. That is not evidence for the Identity API,
  owner-assisted administrative resets, or the hosted setup.

Do not enable hosted notifications solely on this evidence. Live delivery,
account-change coverage through Identity, suspicious-sign-in alerts,
sender-domain configuration and signed product acceptance remain open.
Do not change password proof, owner MFA, or session revocation just to
make a notice fire.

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
  added-factor notification to verified enrollment.
- [Template selection](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/mailer/templatemailer/template.go),
  blob `a0de7f4f20b9884865c47560694d417ef78c3c7a`, chooses the corresponding
  operator template. No upstream template was copied.
