# Reference Flutter domain join controls (ID 114)

The reference Flutter app has separate optional compile-time flags
`IDENTITY_DOMAIN_JOIN_INTAKE` and `IDENTITY_DOMAIN_JOIN_REVIEW`. Both
default to false and require the matching server features when enabled.
These do not configure or approve any actual domain.

Intake explicitly requests review without accepting an email, role, or
organisation from the screen. It shows the same fixed receipt for every
accepted request. The selected team's owner can open a private, paged
review list after fresh MFA. A changed organisation or login session
disposes its list and discards pending results. Opening a list neither
grants membership nor issues or sends invitations. Any invitation remains
a separate explicit action subject to the existing recipient checks.

Widget tests cover the neutral receipt, page scope, hiding late contacts
after a team change, clearing private results and safe MFA guidance.
Real domain verification, signed-device acceptance and installed-product
qualification remain open.
