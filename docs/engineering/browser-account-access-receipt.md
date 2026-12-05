# Require a matching account before showing browser controls

The reference browser used to accept any successful `/me` response
as a profile once the authenticator checks returned. A mismatched or
missing account, an unrecognized role, and a response that is only
an MFA challenge are not evidence for showing signed-in controls.

The browser now binds `/me` to the captured session and checks the
existing exact response shapes. A profile must name the current
account and an existing role. A challenge never becomes a profile.
The existing provider factor/assurance checks still decide whether
to show MFA, and an unknown state keeps the retry screen. The same
receipt is used before allowing the authenticator-removal interaction.
The server and provider still authorize all requests.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`
returns the authenticated user. The Flutter reference already checks its
matching account and expected role. The browser adds a display check for
Identity's own separate `/me` response. No provider code was copied.

The mounted synthetic baseline failed to withhold controls for a different
account receipt. The updated view withholds the controls and lets the
verified account recover on retry. Unit tests cover malformed projections,
phone-only sign-in with an empty email field, and MFA challenges. Pinned
TypeScript, 134 web tests and the offline build passed. This is not
installed-product, hosted or signed-device evidence.
