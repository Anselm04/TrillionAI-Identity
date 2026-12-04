# Web first steps after email verification

The reference web app shows practical first steps on the existing `/verified`
landing after the account email is verified and the same account passes the
existing server profile and MFA checks. The links stay within the account page:
review the existing authenticator controls and active sessions. A signed-out
visitor gets instructions for signing in or resending verification instead of
a success claim. The panel describes the account's verified state; a visit to
`/verified` alone is not evidence that a fresh confirmation link was used.

The provider still controls confirmation and session creation. There is no new
lookup, registration token, server endpoint, client-selected redirect, welcome
email, per-user onboarding flag, privilege or policy change. Hosted templates,
live callback delivery, signed mobile callbacks and product-specific onboarding
are outside this web reference proof.

## Reference and verification

At Identity baseline `20fd3116fb19b5efb5541775d31d8c38932109d2`, reviewed
[Supabase Auth verification source](https://github.com/supabase/auth/blob/de07a71a7245e11076c5cc385afd6cd55b71ef76/internal/api/verify.go)
at the existing provider revision (MIT; blob `90708b9efd374de55dca7c11c6e0727f8bd12afd`),
and [the owner Supabase reference's PKCE guide](https://github.com/Anselm04/Supabase-Source-Code-Reference/blob/ef2d9254ebdc7946a9148aecca93e6fec0a09b61/apps/docs/content/guides/auth/sessions/pkce-flow.mdx)
(Apache-2.0; blob `1f027b53b15a266c0cd4310270e405588a7c6928`).
[Commercial evidence](https://supabase.com/customers/shotgun) is already
recorded in the project. The existing SDK uses the provider-issued PKCE code
and the initiating browser's verifier. This change only uses the authenticated
state produced by that flow; no upstream source was copied.

The disposable mounted browser fixture is part of
`bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link`.
It uses a synthetic mailbox, the pinned Auth provider and the reference app.
It checks the direct unsigned landing, pending signup, an unavailable account
check, the exact confirmed landing after retry, the two local shortcuts, and
sign-out. The fixture also re-runs the mounted email-link and tab session tests.
