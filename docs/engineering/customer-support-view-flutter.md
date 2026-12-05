# Reference Flutter read-only support (ID 107)

The opt-in `IDENTITY_CUSTOMER_SUPPORT_VIEW` compile-time setting is off
by default. A verified customer must explicitly allow the ten-minute
read-only view. Its opaque lookup reference is kept only in the active
widget, disappears at expiry or confirmed revocation, and is never
copied or sent automatically. It is not a sign-in credential.

The owner panel is scoped to a verified owner session. The backend
still enforces fresh MFA, consent and audit. The screen can show only
email verification and whether an authenticator is configured. Switching
sessions or explicitly clearing the view drops late results. It cannot
sign an owner in as a customer or grant access to customer credentials,
billing, or product data.

Reference widget tests cover explicit consent, revocation and discarding
a cleared response. The fixed data contract is checked separately.
Hosted operation, signed-device behavior, and any wider support role
remain separate.
