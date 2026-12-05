# Optional native session persistence (ID-028)

Android and iOS hosts can call `identityFlutterAuthOptions` with
`rememberSession: false` before initializing their single Supabase client.
The reference app exposes a matching build-time setting,
`--dart-define=IDENTITY_NATIVE_REMEMBER_SESSION=false`. The default remains
unchanged: encrypted, device-scoped session storage.

For opt-out, Identity removes and verifies removal of any previously
remembered session for that exact project, then gives Supabase its own
`EmptyLocalStorage` adapter. No session or refresh token is written to
persistent storage. The running Supabase client can still keep an active
session in memory. The OAuth/email-link verifier stays in the existing
protected, project-scoped PKCE store. Storage failure blocks startup
rather than restoring an older remembered login. This does not sign a user
out at the server, revoke a token, or change Web/desktop behavior. It is
a host startup choice, not an in-session toggle.

Reference: pinned Supabase Flutter 2.18.3,
`packages/supabase_flutter/lib/src/local_storage.dart`,
blob `9f2a91bd3f7df90b7c65b43a5c0e65f0537b48b6`, and
`packages/supabase_flutter/lib/src/supabase_auth.dart`,
blob `902ee8948ecabd678672a340325e2d30fa657877`, MIT. Reuses the SDK’s official
nonpersisting adapter without copying code or introducing another issuer.
Flutter CI covers synthetic protected-store success and deletion failure,
scope isolation and retained PKCE. Signed-device behavior remains open.
