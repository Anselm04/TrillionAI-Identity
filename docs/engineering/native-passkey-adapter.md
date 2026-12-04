# Native passkey adapter boundary (ID-007)

The embeddable Flutter SDK exports an opt-in `IdentityNativePasskeys`
adapter. A product retains one adapter bound to its existing
`SupabaseClient` and its supported platform
`PasskeyAuthenticatorInterface`. It cannot configure provider policy,
platform associations or a production site. It does not install a
platform plugin, store credentials, start a second auth client or
replace privileged authenticator MFA. The reference Flutter app does not
offer the controls until a host supplies an authenticator and associates
actual signed applications with its relying party.

The host serializes its interactive authentication methods and supplies
a current-operation predicate. This adapter additionally rejects
overlaps, will not start sign-in over an observed existing session, binds
enrollment to the same non-anonymous provider session, and checks context
again when the platform dialog returns and before provider verification.
An already-issued provider request cannot be rolled back by cancelling
the host's view. The server remains the session and authenticator authority.

## Pinned source

The same already-locked Supabase Flutter release 2.18.3
(MIT, [commercial reference](https://supabase.com/customers/shotgun))
provides the platform ceremony extension in
`lib/src/supabase_passkey.dart`, SHA-256
`f7b6e94cd698ac43f38abf0a066e94f171ff028494db213dc44dad45d8fcafbe`.
Its published archive SHA-256 is
`48bbde226e68bdb293020859a1bfa42d0f3bd2239992fba0ec4f9194cbb842e6`.
The new direct declaration for `passkeys_platform_interface` uses the
exact already resolved 2.11.0 artifact
`1a4a39920a737dfacfb7d4bb8f03bb0d95e9fdb6c3ff2010cfeb7fc5d087eeb1`.
No platform plugin or upstream implementation is copied. The minimum
Supabase Flutter constraint now includes this existing locked interface.

## Qualification boundary

The SDK tests use the locked provider client with a synthetic HTTP
transport and injected authenticator. They check same-client sign-in and
suppress verification when the original context changes while the device
prompt is pending. These tests do not certify the native OS prompt or
deployment. Physical signed devices, approved Android asset links and
iOS associated domains, hosted provider settings and host integration
remain separate acceptance.
