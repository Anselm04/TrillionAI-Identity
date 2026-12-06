# Browser session inventory and revocation receipts

The reference session screen now validates the server projection against
the captured browser session before displaying anything. It requires a
unique set of session IDs and exactly one current row naming the current
session. It accepts only the established date/metadata fields. An unknown,
malformed or wrong-session response clears the old display instead of
leaving it available. The caller's verified session and database still
authorize inventory and revocation.

The existing revoke API returns HTTP 204 after successful scoped
revocation and audit. The browser does not treat a different successful
status as confirmation. It clears uncertain rows and asks the user to
reload rather than automatically trying again. Responses are bound to
the captured session, and a change of login clears the view.

Reference-first: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/logout.go` blob `310b7c0d60688fff3d62ca73b2c71b616c88b882`
returns no content after its scoped database transaction.
`internal/models/sessions.go` blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`
binds session rows to the user. Identity keeps its own narrower
inventory and exact revoke contract; no provider code was copied.

A synthetic mounted browser reproduced the baseline retaining a
mismatched current-session row. The updated fixture confirmed wrong
inventory is withheld, a 200 does not confirm revocation, a 204 does,
and a session change clears the rows. Pinned web typecheck, 132 tests
and the offline build passed. No real user session or host was used.

A session list is displayed only after a final HTTP 200 containing the
exact inventory envelope. An accepted-but-pending or partial reply is not
a completed list, even if its body contains matching rows. The browser
clears previous rows rather than leaving revocation controls actionable.
