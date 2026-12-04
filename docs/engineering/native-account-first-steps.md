# Flutter account first steps

In the reference app, an expandable guide is available to a customer after
the existing MFA and server account checks, and only when the current provider
account has a confirmed email. The app rechecks that the API profile ID
belongs to the initiating session before exposing the account screen. The
guide is keyed by account so its expanded state is not shared across accounts.

The guide points to existing authenticator and session controls. It does not
open a protected action, generate an email, infer a fresh signup from an auth
event, or store a first-visit flag. Installed Android/iOS links and customer
product onboarding need separate qualification.

Reference first: the existing [Supabase verification handler](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/verify.go)
(MIT, blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`) owns confirmation.
The lock-pinned [GoTrue Dart 2.27.3 archive](https://pub.dev/api/archives/gotrue-2.27.3.tar.gz)
(SHA-256 `cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`,
MIT) maps provider `email_confirmed_at` to `User.emailConfirmedAt` in
`lib/src/types/user.dart` (SHA-256
`16d40a5903a15b0f83a2dc4ecc3d981e07a14d063234db27a2313f9d14733343`).
[Supabase commercial use](https://supabase.com/customers/shotgun) is also
documented in the project. No upstream source was copied.

`flutter/test/account_first_steps_test.dart` exercises missing and malformed
confirmation, unavailable profile, administrator exclusion, opening the guide,
and removal of the guide when the profile is no longer authorized. It performs
no HTTP request. The standard Flutter GitHub job runs the widget test.
