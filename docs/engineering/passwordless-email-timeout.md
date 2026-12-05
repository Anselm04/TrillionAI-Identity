# Passwordless email request uncertainty (ID 129)

Web and Flutter send the public email-code request once, without an account
session, against the existing Identity endpoint. A single 20-second deadline
covers response headers and body. Only a complete neutral HTTP 202 receipt
is treated as an acknowledgement. Neither an acknowledgement nor a timeout
establishes that an email was sent or that an account exists.

If the request times out, the code field is available in case a code arrives.
This never sends again, verifies an account or bypasses the provider's
own code verification. The normal rate-limit and failure responses remain
distinct. Public email-code scope does not change the separate sign-in link.

Uses the existing web and Flutter deadline helpers and HTTP dependency.
Reference: pinned Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/mail.go` blob `c29f62e18c4123e5860cf063dfe30149b21c2987`,
preserves provider ownership of verification. Identity adapts client
handling only; no provider code was copied or modified. Synthetic tests
cover acknowledgements, malformed responses, a timed-out transport,
conditional code entry, rate limits and single attempts. No real email
or provider configuration is involved.
