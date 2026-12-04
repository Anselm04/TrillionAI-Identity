# Disposable browser passkey qualification (ID-007)

The passkey-capable provider and web SDK can enroll and sign in a
confirmed synthetic account through a real browser. This qualifies the
provider and SDK at the loopback relying party. It is not yet an
Identity UI, a production configuration, or a signed-device result.

## Execute the fixture

Use the reviewed disposable PostgreSQL, GoTrue and Mailpit binaries
for [the loopback fixture](../../scripts/qualify-email-change-loopback.sh),
the [pinned web dependencies](../../web/package-lock.json), Node 22.23.5
and npm 10.9.9. Set `CHROME_BIN` to an absolute path to a reviewed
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

The feature remains open for embedded UI and account-context handling,
a configured hosted origin, actual Android/iOS app associations and
signed-device testing. Existing privileged fresh TOTP and independent
all-factor owner recovery requirements are unchanged.
