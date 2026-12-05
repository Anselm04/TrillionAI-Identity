# Native account transition boundary (ID 117)

The reference Flutter screen now clears the prior account's form values,
messages, authenticator enrollment display, recovery state, subscription
and session lists when the active provider principal changes. The same
cleanup applies on sign-out, even if no replacement login follows.
Pending account and MFA operations are invalidated so their late
responses do not repopulate the next account's view.

A recovery screen is only opened for a recovery event matching the active
provider session and is closed if that session changes. A same-account
token renewal is not treated as an account switch. This is UI isolation,
not a replacement for the provider session or server authorization.

The Flutter tests cover direct account replacement without a sign-out,
sign-out followed by login and same-account repetition. Existing session
continuity tests separately cover token refresh and session replacement.
This is not a signed-device or installed-product account-switch result.
