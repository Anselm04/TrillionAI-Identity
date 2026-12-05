# Optional repeated password-denial signal (ID 77)

The Identity API can surface a fixed operational event when the same
request-source bucket reaches five provider password-credential denials
in the existing 15-minute rolling window. The feature defaults to off.
Enabling it requires the existing shared rate store and server-only
rate secret. It is a narrow observation, not a compromise verdict or a
full risk engine.

Only the provider's explicit password rejection contributes. CAPTCHA
failures, unverified email, throttling, network failures, and successful
requests do not. Unknown and incorrect credentials remain the same
public response. The counter uses a new source-derived HMAC namespace
in the existing rolling store. The event contains only its name, with
no account, email, password, source, token or digest. The store digest
is pseudonymous and follows the existing rolling expiry and cleanup;
the expiry is not itself a deletion schedule. Approve the operator
cleanup and log handling before activation.

The signal is best-effort, capped separately and never awaited by the
public response. It does not lock accounts, change rate decisions,
notify customers, send data to a third party, or add infrastructure.
It covers the Identity HTTP password path only, not direct SDK login.

At pinned MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/token.go` (blob `2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`)
uses the same credential denial envelope for unsuccessful password
authentication without exposing account presence. Identity uses that
provider distinction and its existing serialized rolling counter.
No upstream code was copied.

The unit and synthetic HTTP tests verify which results count, the
single threshold event, fixed payload, separate digest, unchanged
public replies, and behavior on a failed observation. Hosting
activation, alert routing and broader suspicious-sign-in signals
remain unqualified.
