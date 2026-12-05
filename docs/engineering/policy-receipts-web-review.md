# Optional reusable web policy review (13, 118, 119)

A verified host can render `IdentityPolicyReview` through the package
entry `./policy-review`. It is hidden unless the host explicitly opts in,
passes a current session and supplies the trusted loader and transport
already used by [the receipt SDK](versioned-policy-receipts.md). No document
is provided or hosted here. This UI does not gate signup or access.

The component presents the verified UTF-8 bytes as literal text before
offering either Accept terms or Acknowledge privacy notice. Opening and
closing never record a response. The existing SDK and database validate
the session, current kind, version, digest and backend acknowledgement.
An already recorded version does not display another action. Unconfirmed
results require a fresh review, and stale session results are ignored.
No automatic acceptance, retry or consent to marketing is included.

Reference: Keycloak tag `26.0.8` (commit `9ca0ccddbf9a69d84c8d3391a86251a96ff47ca7`), Apache-2.0,
`services/src/main/java/org/keycloak/authentication/requiredactions/TermsAndConditions.java`
(blob `fa75404f1f6a325ce781ab76137a3cd5ff6f1b6c`) separates document rendering
from an affirmative action. Identity additionally verifies the exact
document digest and keeps this UI optional rather than making it a sign-in
requirement. No upstream source was copied. Actual approved text, legal
publication, host wiring and installed acceptance are separate.

The pinned local web suite, typecheck, production build, package dry run
and mounted loopback Chromium fixture verified the entry and dependencies,
literal verified rendering, no writes on opening or closing, two different
explicit actions, wrong digest rejection, and stale-session isolation.
