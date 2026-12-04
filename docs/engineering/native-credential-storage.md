# Native Identity credential storage (ID-049)

The Flutter reference app previously used Supabase's default Android/iOS
preferences for its saved authenticated session and GoTrue PKCE verifier.
The reference startup now hands both storage paths to the operating system's
protected storage, while retaining the same Supabase authentication authority.
The SDK integration entry point is `identityFlutterAuthOptions` in
`native_auth_storage.dart`; product hosts must use it or supply an equivalent
protected store when constructing their own Supabase instance. The separate web
and desktop defaults are unchanged.

The namespace binds protected entries to the exact provider URL. Session
persistence and pending PKCE state use different keys. Android uses the
plugin's Keystore-backed key protection in an Identity namespace. iOS opts
out of synchronization and uses the unlocked, this-device-only keychain
policy. If protected storage cannot be read at startup, Identity does not
start Auth with the previous preference store. The previous preference keys
from this reference startup are removed, not copied into the protected store.
Users upgrading an existing native build should sign in again and restart any
pending verification or recovery link if needed. No credentials are printed.

## Pinned implementation references

- Supabase Flutter 2.18.3 archive SHA-256
  `48bbde226e68bdb293020859a1bfa42d0f3bd2239992fba0ec4f9194cbb842e6`.
  Reviewed `lib/src/supabase.dart` and `lib/src/local_storage.dart` (SHA-256
  `061b041389b0a267aacda21acfa3c5528794205848c231cc2ac7c2c43db09a1f`
  and `90c46b783f1a3f9c5afaf523d54143892bf2b629daae70788b413b5702522e2f`).
  The provider's MIT license and commercial reference are covered by AGENTS.md.
  GoTrue 2.27.3 archive SHA-256
  `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`
  defines the separate verifier key and async storage contract.
- flutter_secure_storage 10.3.4 archive SHA-256
  `fe638107c5f69119156ada2db5a57734385fac3f64430bd7252a00d3ead2ca4b`,
  BSD-3-Clause license SHA-256
  `55dafb084270616f95b9bea53654adda8bdcad95c022a83c4cf8769073f829fa`.
  Reviewed its Android storage implementation, Dart platform selection and
  native options before integrating. This is a dependency, not copied code.

## Qualification boundary

Offline tests use the Flutter platform channel and preference test double.
They do not attest Android or iOS key protection, signed upgrade behavior or
product host settings. Host release qualification must verify that Android
backup excludes the protected plugin records and iOS uses the required keychain
access for the actual signed app. Exercise cold start, upgrade, locked-device
failure/retry, clean logout, captured callback and no restoration of legacy
preferences on real approved devices. Nothing in this change installs or
deploys a product, configures a live provider, or replaces a product's native
build settings.

The resolved lock retains all existing package versions and checksums.
It records the existing shared_preferences dependency as direct for verified
legacy cleanup. The iOS bridge resolves flutter_secure_storage_darwin 0.3.2
(archive SHA-256
`82329fa5cdf343773b1b6897dea959105a29f092454259edff92f9f6637e8149`).
Its `FlutterSecureStorage.swift` maps the selected option to
`kSecAttrAccessibleWhenUnlockedThisDeviceOnly`; the plugin maps the
synchronization option independently.

Five targeted platform-channel tests passed on the pinned Flutter 3.50.1
and Dart 3.14.0 toolchain in [the disposable runner](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47266022239).
No credentials, real accounts or signed devices were used.
