# Account email change qualification (requirement 92)

Baseline `291c00836cf48fdbefa47563e859b91eccb64d2e`. Inspected Supabase
Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76` (commercial reference
evidence in AGENTS.md): `internal/api/user.go` blob
`f96b174ef7fcc1df90660aed9eb7ada6858840f8` starts the request and creates the
provider's PKCE flow when configured; `internal/api/verify.go` blob
`90708b9efd374de55dca7c11c6e0727f8bd12afd` handles a partial confirmation
under secure two-address policy and applies the change after verification.
The existing [provider SDK contract](https://supabase.com/docs/reference/dart/auth-updateuser)
describes the redirect and conditional two-email policy. Identity delegates
to that SDK. No upstream code, route, token handler or provider setting was
copied, rewritten or changed.

Both reference clients use the reusable Identity SDK request. It trims and
validates the new address, rejects a no-op, requires an exact configured HTTPS
verification URL and checks session continuity around the provider call.
A pending success is accepted only when the response belongs to the same user
and still shows the old address. The client never reports that the address
changed just because it requested confirmation. SDK or provider errors are
not printed to the user. A local error after dispatch does not roll back or
prove the absence of a provider-side action.

Offline fixtures exercise signed-in request shape, exact callback, rejection
of invalid input or apparent immediate completion, provider failure and web
session changes. The fixtures do not send or consume any email. For later
acceptance, use an authorized configured Supabase test environment and two
operator-controlled mailboxes. Verify first that Secure Email Change is
configured, then verify that the old contact remains effective until both
valid confirmations, that the expected hosted/signed callback returns
correctly, and that after completion the authoritative provider reports the
verified new contact. Keep this gate open until the workflow is observed.
