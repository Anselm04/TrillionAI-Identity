# Disposable browser passkey qualification (ID-007)

The passkey-capable provider and web SDK can enroll and sign in a
confirmed synthetic account through a real browser. This qualifies the
provider, SDK and mounted Identity web UI at the loopback relying party.
It is not a production configuration or a signed-device result.

## Execute the fixture

Use the reviewed disposable PostgreSQL, PostgreSQL client, GoTrue, PostgREST
and Mailpit binaries for [the loopback fixture](../../scripts/qualify-email-change-loopback.sh),
the [pinned web dependencies](../../web/package-lock.json), Node 22.23.5
and npm 10.9.9. Build the Identity backend locally before running. Set `CHROME_BIN` to an absolute path to a reviewed
sandbox-capable Chromium executable. Set `PLAYWRIGHT_CORE_DIR` to the
absolute package directory for `playwright-core` 1.57.0, installed in an
isolated tools directory, not the app dependency graph.

```sh
bash scripts/qualify-email-change-loopback.sh --include-browser-passkey
```

The mode refuses other fixture switches and opens only disposable
loopback services. The browser runs with its sandbox enabled and a
loopback site allowlist. WebAuthn uses a browser virtual authenticator,
not synthetic WebAuthn response payloads. The test uses random fixture
accounts and never prints credentials, authenticators or session data.
It does not enumerate the authenticator's private key material.

## Executed checks

- Registration before signing in is refused.
- A confirmed, signed-in test account enrolls a passkey. Its passkey
  inventory shows the enrolled key; a distinct account sees none.
- After signing out, a cancelled passkey sign-in leaves no session.
- A completed passkey sign-in establishes the original account, and
  the provider confirms it is the same user.
- The mounted Identity app exports a passkey sign-in button, and a
  signed-in customer can enroll with its Account security control.
  The local Identity API verifies the provider bearer and account.
  The password fallback is disabled while the modal is pending and
  restored after cancellation. A fresh passkey sign-in returns to the
  same verified account.
- The mounted customer inventory shows only the customer's enrolled
  credential. Dismissing confirmation does not change it. Confirmed
  removal is reported only after the provider lists it as absent.
  The removed passkey no longer signs in; the same customer still
  signs in with their existing password.
- The unchanged default email-change mode still passes both
  confirmation orders.

The run used [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/)
158.0.8127.107, headless Linux archive SHA-256
`a471489f6d63a8bf235009d2a74f4465e9adff3c79eb8620602775a284b999af`,
and the disposable GoTrue executable SHA-256
`4191255f0c4a5b17101b168d70f48622f053b9f4ec7e546f71e3c51aec9f9d24`.

## Reference and limits

Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT license
blob `56e5196da51c5c380aaf322bba4bc853e8b68805`, provides the gated
registration and authentication routes. Reviewed original source:
`internal/api/passkey_registration.go` blob
`4f772d710618fc6e74a4daeb287211580095a3d5` and
`internal/api/passkey_authentication.go` blob
`6967d3f0a530b5e133e14f4f568f626a6a354efa`.
[Commercial evidence](https://supabase.com/customers/shotgun).
The test drives the existing provider through the
[reviewed web SDK](passkey-web-sdk-preflight.md) and documented
[Chrome WebAuthn test interface](https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/).
No upstream code was copied.

## Configuration and boundaries

Web passkeys are off by default. The mounted account screen and the
embeddable sign-in component enable the controls only for an explicitly
configured exact browser origin in a secure credential-capable context.
The reference web app accepts that origin through
`VITE_IDENTITY_PASSKEY_ORIGIN`; a host mounting the sign-in component
can pass `passkeyOrigin`. Configure the provider's relying party separately;
do not infer it from an arbitrary product host. No production enablement
was performed. Browser ports and the HTTP localhost origin are disposable
test settings, not production configuration.

The same mounted sign-in surface serializes password, signup, email-code
verification and passkey attempts. Cancellation requests abort the browser
dialog without releasing the form gate early; a provider request already
verifying is not guaranteed to be cancellable. Independent host surfaces
outside the embedded controls are not synchronized by this UI gate.
The provider remains authoritative for sessions. Only a verified customer
profile gets the new account-screen enrollment control; privileged fresh
TOTP and independent all-factor owner recovery remain unchanged.

Passkey list and removal delegate to the same provider session. The
reviewed Supabase Auth `internal/api/passkey_manage.go` blob
`5ce86d26eb32f35caf1ac28c411cd4646ecc648f` binds listing and deletion
to the authenticated account, enforces the provider's MFA assurance
policy for removal, and records its audit event with the mutation. No
upstream code was copied. Removing a passkey is not a session revocation.

Hosted origin, actual Android/iOS associations and signed-device
acceptance remain open.
