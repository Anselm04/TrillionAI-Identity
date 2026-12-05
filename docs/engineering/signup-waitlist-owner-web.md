# Optional web owner waitlist review (ID 10)

`VITE_IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW` defaults to false. The section
renders only when the current profile belongs to the signed-in owner and
the browser observes a first-party MFA session. The API independently
requires fresh TOTP and rechecks authorization. The client does not
prefetch the queue; the owner must explicitly open it.

The screen shows one bounded page at a time. It verifies the response
shape and exact next cursor, rejects unexpected private fields and
duplicate IDs, and never sends emails as cursor arguments. The browser
does not persist contact details. Loading a different page, clearing,
or switching away from the session removes the previous results and
prevents a late response from bringing them back.

Reference-first: uses the repository's existing owner lookup gate and
account-scoped operations rather than introducing a second authorization
source. The verified upstream precedent for the bounded server list is
recorded in [owner waitlist review](signup-waitlist-owner-review.md).

Verified with web typecheck, production build, 104 web tests, and a
synthetic mounted Chromium fixture using Playwright Core 1.57.0.
The fixture uses a loopback page and synthetic contacts, with no
provider connection. This change does not display decision controls
or enable hosted/mobile acceptance.
