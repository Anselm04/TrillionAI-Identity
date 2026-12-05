# HTTPS for the supplied browser Identity API (ID-040)

The reference browser API and opt-in email-link delivery use the same
explicit HTTPS origin policy. A release build does not fall back to a
development origin. The Vite development flag allows the existing loopback
default and explicit loopback HTTP only during development. Credentialed
API requests still reject redirects; email links still omit credentials and
require the same configured callback.

This follows the repository's browser Auth configuration
(`web/src/auth-project-config.ts`) and Flutter release API boundary
(`flutter/lib/identity_api.dart`), without changing the provider, user
session, tokens, or any embedding product. Set `VITE_IDENTITY_API_URL` to
the intended HTTPS origin for release. Signed clients, hosted TLS, reverse
proxies and deployment acceptance are outside this change.
