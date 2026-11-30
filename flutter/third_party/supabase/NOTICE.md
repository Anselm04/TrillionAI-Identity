Supabase Flutter MFA example, Apache-2.0, from Anselm04/Supabase-Source-Code-Reference revision ef2d9254ebdc7946a9148aecca93e6fec0a09b61.

- `examples/auth/flutter-mfa/lib/pages/auth/login_page.dart`, blob `19fecb7eab8ff2a373a0be7d7fd472fe7659ba09`.
- `examples/auth/flutter-mfa/lib/pages/auth/register_page.dart`, blob `09d05dee70d35b02c1c1af747e2080e9e81a8316`.

The provider calls are reused in `lib/trillionai_identity.dart` with an injected client and product callback URLs. Identity preserves password whitespace and applies its existing signup validation. Products own navigation and session presentation.

The embedded MFA methods follow the example's `examples/auth/flutter-mfa/lib/pages/mfa/enroll_page.dart` (blob `15f129ccd2dd8522217fb32ff5cf6cf074a9b6f9`) and `verify_page.dart` (blob `45b00b2eca558c36d4ffa9a53efd5591f14f375f`). Identity uses the locked SDK's combined challenge-and-verify method and preserves the product's existing assurance checks.

Phone verification follows `apps/docs/content/guides/auth/phone-login.mdx`
from the Supabase owner reference, blob
`13ea1250d93f3c0a9d65a2ca783fe9f9ccb96162` (Apache-2.0). Identity delegates
the phone update and verification to the product's Supabase Flutter client.

Phone-only signup, password sign-in and SMS sign-in adapt the Supabase owner
reference `apps/docs/content/guides/auth/passwords.mdx` (blob
`e30d48bbdb0b42a7399d051b8c351fc56d3c5c7d`) and `phone-login.mdx`
(blob `13ea1250d93f3c0a9d65a2ca783fe9f9ccb96162`), Apache-2.0. The embedded
client delegates passwords and SMS code handling to its pinned Supabase SDK.
