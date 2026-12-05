# Roaming USB security-key qualification (ID-067)

The existing web passkey flow also accepts a discoverable credential on a
roaming CTAP2 authenticator configured for USB transport and user
verification. This change adds a disposable test only. It does not add a
second authentication system, turn on passkeys by default, or treat a key
as privileged TOTP MFA.

```sh
bash scripts/qualify-email-change-loopback.sh --include-browser-security-key
bash scripts/qualify-email-change-loopback.sh --include-browser-passkey
```

Use the [pinned browser and disposable GoTrue setup](passkey-browser-qualification.md).
Both runs passed locally with synthetic accounts. In the USB run, Chromium
simulated the external transport, enrolled a credential on the actual
reference screen, checked account-scoped inventory, cancelled the device
request without losing password fallback, signed into the verified account
with the key, and confirmed that removing it stopped subsequent key sign-in.
The original internal-authenticator run passed separately.

A simulated USB transport does not qualify any physical key, OS pairing or
PIN dialog, older non-discoverable keys, NFC/Bluetooth, signed mobile
applications or hosted provider configuration. No authenticators or
customers outside the disposable fixture were used.

## Reference-first provenance

At Identity baseline `00272394b7fba0d0f758b3f363cf8b8f26c01e19`, inspected
locked Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT,
[commercial evidence](https://supabase.com/customers/shotgun)):
- [WebAuthn configuration](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/passkey_webauthn.go),
  blob `104eda515c0c292b0f79ada8a9d1df4505abb45e`, requires a discoverable
  credential without forcing a platform attachment.
- [Registration](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/passkey_registration.go)
  and [authentication](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/passkey_authentication.go),
  blobs `4f772d710618fc6e74a4daeb287211580095a3d5` and
  `6967d3f0a530b5e133e14f4f568f626a6a354efa`, continue to own
  challenge verification.
- [Chrome DevTools WebAuthn protocol](https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/)
  supplies the virtual authenticator transport; the actual pinned Chromium
  158.0.8127.107 exercised it. Original fixture change, no upstream code copied.
