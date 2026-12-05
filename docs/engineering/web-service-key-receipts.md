# Verify the one-time browser service key receipt

A browser could previously show the last one-time key while a replacement
request was pending, or show a one-time key panel for a response without a
valid issuance record. The old display is cleared before another issuance.
The panel now checks the actual Identity contract: one-time display
confirmation, matching requested name, credential ID, expected read scope,
canonical expiry and an opaque Identity service-key shape. It keeps only the
key needed for display and clears it on session change. An ambiguous
response does not auto-retry or imply that nothing was created; the operator
can inspect the credential list before acting. Server authority, key
generation, scopes, revocation and customer data remain unchanged.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/models/oauth_client.go` blob
`1e34c187959509fc33069f2ca247f64d9e7c300c` and
`internal/api/oauthserver/client_auth.go` blob
`a911d983ac2128c845668d2681885b5acf37515c` separate confidential identity
from public clients and omit the stored secret hash. Identity service keys
are independent from OAuth secrets. The browser checks its own exact
issuance response; no provider code was copied.

The pinned Node typecheck, 130 web tests and offline build passed. The
mounted `web/scripts/qualify-service-key-receipt.mjs` fixture used synthetic
keys only. It checked valid display, clearing an old key on ambiguous
replacement and suppressing a late receipt after replacement sign-in.
Neither real secrets nor a vault, service consumer, or hosted project were
used. See [service credential qualification](service-credential-qualification.md)
for the separate backend rotation evidence.
