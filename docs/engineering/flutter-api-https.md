# HTTPS for the supplied Flutter Identity API (ID-040)

Profile and release builds require a configured `IDENTITY_API_URL` HTTPS
origin. An omitted build setting or cleartext URL cannot fall through to
a development endpoint. Debug builds may use cleartext only on localhost,
loopback or the Android emulator's local bridge; the default applies only in
that mode. Both public and bearer requests resolve on that exact origin
before sending data, preserving encoded pagination queries. Both retain
the existing no-redirect rule. No Supabase token, policy or authority was
changed. Products using their own API adapter must enforce its transport.

## Exact reference and qualification

Reviewed the locked MIT Supabase Flutter package `2.18.3`,
`lib/src/supabase.dart` SHA-256
`061b041389b0a267aacda21acfa3c5528794205848c231cc2ac7c2c43db09a1f`.
It takes an explicit project URL and uses the compiler's debug-mode
constant for debug-only behavior. The existing Identity API remains
separate from Supabase. [Commercial example](https://supabase.com/customers/shotgun)
and [Flutter's debug-mode definition](https://api.flutter.dev/flutter/foundation/kDebugMode-constant.html).

Reviewed the locked BSD-3-Clause Dart HTTP `1.6.0` native and browser
send paths, `lib/src/io_client.dart` SHA-256
`fceaee3aa9190704b390fd31ccb4422a73caf37f048371c7e9fb4a5739e315ed`
and `lib/src/browser_client.dart` SHA-256
`aa4bebe611143318cf8f2ff68599fa4c8c07a8a7cdb0e4e6390eb36a7a432c27`.
They honor `followRedirects: false` with the native request flag and
browser Fetch's redirect error mode respectively. No code was copied and
no dependency changed.

The checked-in Flutter policy tests are network-free and run under the
existing Flutter CI job. They cover profile/release URL rules, debug loopback
handling, malformed origins and encoded query values. Separately qualify
actual signed clients, certificates, public endpoints and reverse proxies
in the selected hosting environment. No live system was changed.
