# Reference Flutter public-key boundary (ID 128)

The reference Flutter launcher refuses recognized Supabase server keys
in `SUPABASE_PUBLISHABLE_KEY` before it initializes local Auth storage,
creates an HTTP client, or initializes Supabase. Classification covers
modern secret prefixes and legacy JWT claims for service and admin
roles. Profile and release startup and the local config preflight
also require a documented public shape: publishable prefix or legacy
anonymous role. An unsupported opaque value is not treated as safe.
This performs no signature verification or remote key lookup.
Supabase remains responsible for validating public credentials. The
[Supabase key guidance](https://supabase.com/docs/guides/api/api-keys)
distinguishes keys intended for clients from server-only keys.

Run `dart tool/check_public_auth_config.dart identity-public.json` from
`flutter` before the compiler reads that same JSON file. This local
preflight never prints the key or file contents. A runtime refusal
cannot remove values already compiled into a binary. Keep only public
values in native build inputs and never distribute an artifact built
with server credentials. The reference launcher does not enforce how
another product builds its own native app.

Checked with pinned standalone Dart against synthetic public, anonymous,
secret, service, admin and malformed configurations. CLI diagnostics
were verified not to echo values. Hosted setup and secret provenance
are separate.


A synthetic unknown value previously passed the local preflight. The
updated standalone Dart checks confirmed refusal on unknown and known
privileged fixtures, acceptance of documented public-format fixtures,
and generic errors without values. The preflight must run before
compilation; a runtime refusal alone cannot remove embedded data.
