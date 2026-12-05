# Customer-consented support view (ID 107)

Identity's default-off support view requires an explicit confirmation sent
by a verified ordinary customer. The resulting opaque reference is usable
only by a freshly MFA-verified global owner, for at most ten minutes, while
the consenting first-party session remains active. The customer can revoke
consent immediately. Repeating the same confirmation within the same
session does not extend the deadline.

The owner sees only whether the account's email is verified and whether a
verified authenticator is configured. The reference is deliberately not an
authentication token. It confers no customer login, role change, billing,
session export, secrets or write permission. The recipient account is
never entered into the owner client. No email or other external message
is sent by Identity.

Consent, actual reads and revocation are recorded without storing the
reference in the audit event. The owner and customer roles are checked
again inside the database transaction. The synthetic disposable fixture
verifies the restricted response, denial without owner authority and fresh
MFA, another account's inability to revoke, expiry, customer sign-out and
that audit failure prevents disclosure. No live account, installed UI or broader impersonation is qualified.

## Reference web controls

A default-off setting enables the customer and owner controls. The
customer must explicitly check consent before the app requests a
reference. The reference is only in memory, hides at expiration or
sign-out, and is not automatically copied or shared. Revocation is a
separate action. The owner manually enters the opaque reference; only
the two allowed booleans can appear and logout clears old results.

Mounted Chromium exercises consent, expiry, revocation, and discarding
late owner results. Hosted support operations and signed devices still
need independent qualification.

## Expired reference cleanup

An authorized database operator may remove at most 250 expired support
references per call. The runtime cannot call this operator function and
nothing is scheduled or enabled. Expiry already prevents reads; cleanup
removes a stale reference without changing current consent or deleting
audit history. The disposable fixture verifies the one-row batch against
two expired references and confirms an active grant is preserved.
