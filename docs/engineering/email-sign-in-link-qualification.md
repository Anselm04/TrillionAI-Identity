# Email sign-in link qualification (ID-005)

The opt-in reference web flow uses the same Supabase PKCE client that
will accept the callback. The Identity API receives only the email and
public S256 challenge, applies the existing email delivery quota, and
sets the exact `/sign-in/link` callback from its configured app URL.
It accepts no client-supplied callback, scheme, verifier or delivery
decision. The public receipt is the same whether or not mail was sent;
the provider's outcome is not returned. Existing account-only policy
is retained. No raw bearer token is sent in an email.

Both gates are off by default. Before a future hosted activation, verify
the exact provider allowlist, app and backend configuration, email
delivery policy and provider template. The ordinary numeric code uses
a separate callback and template branch. Do not switch the provider's
entire passwordless template to link-only if numeric sign-in must keep
working. No live template, provider switch, deployment or customer
communication was performed.

## Local proof

Using the locked Node/npm versions, the web dependencies, a built
backend and reviewed disposable PostgreSQL, PostgREST, GoTrue and
Mailpit tools:

```sh
bash scripts/qualify-email-change-loopback.sh --include-magic-link
```

The fixture provisions a disposable template router with two exact
behaviors: the dedicated link callback produces the link; the existing
numeric route keeps its code-only mail. It uses two unique synthetic
addresses and confirms the eligible account through its ordinary signup
first. The request creates no session, the registered and unknown
addresses produce identical neutral receipts, and the unknown address
receives no mail. The exact callback contains only a one-time code;
the initiating SDK exchanges it into the same provider-confirmed
account. Following the used link again cannot issue another credential.
The same disposable provider also delivered and redeemed the separate
numeric code. Ordinary email-change confirmation orders remain
unchanged.

The optional mounted qualification uses reviewed Chromium and
Playwright, plus `certutil` to trust only the disposable fixture
certificate in an isolated browser home. Supply the same
`CHROME_BIN` and `PLAYWRIGHT_CORE_DIR` as the browser passkey fixture:

```sh
bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link
```

A separate confirmed test account used the mounted “Send sign-in link”
control in Chromium. The same browser opened the captured link,
landed on the exact callback, established the same verified account
through the real Identity API, and removed the one-time code from
the address bar. The browser test used no shared profile and did not
disable certificate verification.

This qualifies the mounted reference web app, client transport and
Identity API against the disposable provider and mail fixture. It
does not certify the hosted provider or its account-level timing,
actual email delivery, signed devices or a second browser. The
initiating browser retains the verifier.

## Exact upstream basis

Supabase Auth commit `de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT:
`internal/api/otp.go` blob `5f12b0bbe368d12ceb0bc36f8d75963293302b49`
and `internal/api/magic_link.go` blob `1422b33888838efab45358e253a0b929b33343b9`.
The locked browser Auth JS 2.117.1 `GoTrueClient.ts` SHA-256
`7552500e375665e28acf23fb552ccbf1ef11379afab15859b2f670f1ae9aee9f`
generates and retains the PKCE verifier and sends the S256 challenge.
[Supabase passwordless documentation](https://supabase.com/docs/guides/auth/auth-email-passwordless)
and [commercial use](https://supabase.com/customers/shotgun). No
upstream implementation was copied.
