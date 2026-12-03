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

The first three use the provider's `ConfirmationURL`; neither these templates
nor the recipient choose a redirect. Keep the provider's exact callback allowlist
and secure two-address email change enabled where required. Numeric sign-in uses
`Token` with no clickable link, tracking assets, or external resources. Do not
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
