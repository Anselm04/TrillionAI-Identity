# Confirm Flutter support consent

The reference Flutter app retains the captured Identity session when
opening or revoking a read-only support grant. The consent transport
requires the existing 201 creation status before checking the grant, and
requires a bodyless 204 before the interface confirms revocation.
The owner view also requires a 200 response before its strict payload check.
Unconfirmed changes are not automatically repeated. The backend, grant
permissions and read-only eligibility are unchanged.
