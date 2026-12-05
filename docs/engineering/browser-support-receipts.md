# Confirm read-only support actions in the reference browser

The existing Identity API acknowledges opening support with HTTP 201,
revoking it with HTTP 204, and loading a private owner view with HTTP 200.
The reference browser only presents success for the exact operation and
keeps the existing typed receipt, fixed private guidance, expiration and
session-change checks. An ambiguous revocation does not claim that access
ended. Neither the server nor support permissions change.
