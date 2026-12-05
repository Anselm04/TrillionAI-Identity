# Public recovery-request privacy and provider deadline (IDs 58, 129)

The Identity HTTP recovery request gives the configured provider an
eight-second deadline and does not follow redirects or retry. A timeout
does not prove that a provider failed to send a message. An account's
email-specific cooldown returns the same neutral acknowledgement as other
recipient outcomes; the public route does not state whether a mailbox
belongs to an account or whether mail was sent. General service
throttling and operational outages remain separate and do not disclose
provider diagnostics. No change to the recipient, reset token, callback,
or provider CAPTCHA policy.

The pinned MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` treats password recovery as
a provider-owned operation in `internal/api/recover.go` (blob
`7c967aaf009624b5479080292904650c3789806c`). Its mail handling emits a
specific cooldown error; Identity normalizes the public result without
changing the provider limit. The shared deadline uses the same locked
SDK fetch binding as [password login](password-provider-deadline.md).

The disposable HTTP contract fixture uses synthetic provider responses
to verify neutral acknowledgement, separate service outcomes, optional
CAPTCHA forwarding, bounded transport and redirect refusal. It does not
send real mail or change hosted settings.
