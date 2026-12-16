# Identity authentication email templates

The files in [supabase/templates](../../supabase/templates) are versioned
operator inputs, not deployed configuration. Select the matching Supabase Auth
template slot rather than substituting one body for another. Nothing is installed
by merging this repository.

| Supabase Auth slot | Tracked body |
| --- | --- |
| Confirm signup | [Signup confirmation](../../supabase/templates/signup-confirmation.html) |
| Reset password | [Standard password recovery](../../supabase/templates/standard-password-recovery.html) |
| Change email address | [Confirm email address change](../../supabase/templates/email-address-change.html) |
| Magic Link (used by Identity for numeric sign-in only) | [Numeric email sign-in](../../supabase/templates/numeric-email-sign-in.html) |
| Passwordless registration (not installed; operator-selected) | [Passwordless registration](../../supabase/templates/passwordless-registration.html) |

The first three use the provider's `ConfirmationURL`; neither these templates
nor the recipient choose a redirect. Keep the provider's exact callback allowlist
and secure two-address email change enabled where required. Numeric sign-in uses
`Token` with no clickable link, tracking assets, or external resources. The passwordless registration body includes both `Token` and `ConfirmationURL` and must not be substituted for this link-free sign-in body. Signup confirmation also includes `Token` beside the existing confirmation link, marked `signup-otp`, so this fixture does not treat that message as the link-free OTP. Do not
substitute this mode for a separate magic-link sign-in flow. Do not apply the
standard password reset body over a project recovery template used by
owner-assisted recovery; that mode has a separate callback and is not part of this
template package. Before any hosted change preserve the currently installed
template configuration and verify its actual configured callbacks.

Reviewed [Supabase's template variable documentation](https://supabase.com/docs/guides/auth/auth-email-templates)
and exact pinned Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial reference in [AGENTS.md](../../AGENTS.md)). `internal/mailer/templatemailer/template.go`
(`a0de7f4f20b9884865c47560694d417ef78c3c7a`) selects configured bodies, and
`internal/mailer/templatemailer/templatemailer.go`
(`72ef42c2606fd41d11a9f32f2c3f9691bf7f503b`) supplies the provider-generated link
or code variables. The tracked bodies are original, not copied from defaults.

Use the disposable [email-change qualification setup](email-change-qualification.md),
build the Identity backend, then run
`bash scripts/qualify-email-change-loopback.sh --include-email-templates`.
The real pinned Auth instance renders the tracked files and delivers only to
synthetic loopback mailboxes. The fixture checks each rendered marker to avoid
crediting provider default fallback, requires exact provider verification URLs,
and exercises signup, both orders of secure email change, recovery, and numeric
code sign-in. Hosted email delivery, sender domain, installed templates and
signed-device callbacks still need independent acceptance.

## Flutter reference verification feedback

Flutter now matches the web reference's bounded feedback for email
sign-in codes: ordinary rejection remains neutral; a provider limit
asks the person to wait; and outages, malformed responses, or absence
of a session do not imply the code was wrong. A late result cannot
clear a different address or code. A successful result must belong to
the provider session currently in the app before the UI continues.
This does not change how the provider sends, verifies, or expires codes.

Reviewed the lock-pinned
[gotrue 2.27.3 package](https://pub.dev/api/archives/gotrue-2.27.3.tar.gz)
(archive SHA-256 `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`,
MIT license SHA-256 `334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936`).
In `lib/src/gotrue_client.dart` (SHA-256
`df85d7f56f64d1384bd41ae29f96050ac6f38f35942f8b4f2ad010dc11e8db14`),
`verifyOTP` returns an AuthResponse and only installs a session when
one exists. `lib/src/fetch.dart` (SHA-256
`91f10515d02dd3187385b264af6df63319da164bf28cfca309475cd8cb7df1f8`)
and `lib/src/types/auth_exception.dart` (SHA-256
`43833048e8261a91b10884e61daabd80ba5afe9627015c620da35d16a0b261fa`)
distinguish HTTP statuses from request failures. The
[Supabase paid-customer reference](https://supabase.com/customers/shotgun)
documents commercial use. No provider source was copied.

The pinned Flutter CI fixture covers denial, throttling, outage or
malformed/sessionless responses, and a synthetic successful result.
It does not exercise hosted delivery, a mounted device, or any real
account. The disposable numeric delivery proof above remains separate.
