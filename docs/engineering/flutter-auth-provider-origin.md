# Flutter Auth provider origin (40, 132)

Supabase Auth remains the configured password, session and factor
authority. The backend checks its configured provider URL in
`backend/src/config.ts`; the web Auth entry validates it in
`web/src/auth-project-config.ts`. The Flutter API origin is a separate
[boundary](flutter-api-https.md), not the Supabase Auth endpoint.

The Flutter reference entry validates its Auth provider before creating
the SDK or HTTP client. Profile/release and Android/iOS protected
storage require unambiguous HTTPS. Debug desktop/web may use only the
exact localhost, IPv4 loopback or IPv6 loopback address over HTTP.
User information, whitespace, backslashes, query strings, fragments
and invalid ports are refused. Ordinary HTTPS gateway paths remain
supported, and normalized valid secure-storage namespaces are unchanged.

Local Dart regression covers the policy and benign fixtures only.
This does not enable a new provider, change hosted settings, attest
certificates, or certify an installed or signed build.
