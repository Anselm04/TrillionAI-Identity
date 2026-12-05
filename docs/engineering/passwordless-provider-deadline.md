# Passwordless email provider deadline (ID 129)

The Identity email-code endpoint makes one provider request, bounded by
an eight-second transport deadline, with redirects disabled. It neither
retries the request nor exposes provider account or delivery errors. The
public acknowledgement remains neutral. A provider can still finish
sending after a disconnect; the endpoint does not promise delivery.

This change is scoped to the existing email-code request, not login,
verification, recovery, registration, link sign-in, or other Auth clients.
It preserves the existing CAPTCHA forwarding, disabled auto-creation,
configured callback and application rate policy.

Reference-first: the locked `@supabase/auth-js` 2.71.1
`dist/module/GoTrueClient.js` SHA-256
`4b14ebe723579358a4351e66ee15da7a2e05ab3c7c915b047b0bc4ad21055a20`
makes a single provider OTP call and accepts the configured auth transport.
Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`
`internal/api/mail.go` blob `c29f62e18c4123e5860cf063dfe30149b21c2987`
owns provider-side mail delivery. Uses platform cancellation without a
new dependency or copying provider source.

The offline transport tests exercise the deadline, inherited abort and
single attempt. Disposable Auth and Mailpit distinguish local delivery
from a hosted mail acceptance claim.
