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

### A different login for the same account is also a boundary

Reference web and native views clear transient authenticator setup and
security form state on replacement of the provider session, including a
new login for the same user. Ordinary token rotation keeps the existing
presentation scope. Web authenticator operations also discard UI results
when their original account operation has been invalidated. Recovery
state for a new recovery event starts only after old presentation is
cleared. This is not a change to authentication or token verification.

Reference: inspected the pinned MIT Supabase Auth JS 2.117.1
`src/GoTrueClient.ts`
(SHA-256 `7552500e375665e28acf23fb552ccbf1ef11379afab15859b2f670f1ae9aee9f`):
local auth publication is distinct from cross-tab rebroadcast and
recovery has its own event. Identity reuses the existing account/session
continuity comparison, not raw token equality. No upstream code copied.
