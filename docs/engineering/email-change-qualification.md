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

## Disposable provider qualification (3 December 2026)

Tested Identity baseline `85a906defd02b0a90a1f17cdb05bed40a1ae8ef5` with
Node `22.23.5`, locked Supabase JS `2.57.0` / Auth JS `2.71.1`,
PostgreSQL `16.16`, Mailpit `1.34.1`, and unmodified Supabase Auth
`de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT, license blob
`56e5196da51c5c380aaf322bba4bc853e8b68805`) built with Go `1.27.4`.
The Auth files above own the transaction and link redemption; no upstream
implementation was copied. The pinned provider requires **mail autoconfirm
off** in addition to secure email change being enabled for the two-address
flow. The runner sets both explicitly and verifies the actual outcome.

- Old address first: two synthetic inboxes received distinct links. The
  authoritative provider still reported the old address after the first link
  and returned no authorization code. The second link returned a PKCE code
  on the exact locally trusted HTTPS callback. Identity exchanged it and
  confirmed the verified new address belonged to the same principal.
- New address first: the same assertions passed in the reverse order.

Replay with [the disposable runner](../../scripts/qualify-email-change-loopback.sh).
It requires Node, the web lockfile installed, OpenSSL, curl, coreutils
`timeout`, and local binaries at the versions above. Use a non-root
account, a fresh isolated workspace and unused loopback ports. Set absolute
`PG_BIN` (Postgres bin directory), `AUTH_BIN` (GoTrue executable), and
`MAILPIT_BIN` (Mailpit executable), then run
`bash scripts/qualify-email-change-loopback.sh`. The runner uses a fresh
local database, generated test secrets and certificate, and in-memory SDK
sessions. It restricts SMTP recipients to the synthetic `identity.invalid`
domain, does not relay mail, and removes the scratch state at exit. It is
not part of the normal offline validation workflow.

The HTTPS landing route in this harness is a fixture at the web reference's
`/verified` path, not a rendered product application. It exercises the
real Identity web SDK callback exchange, not browser SDK auto-detection,
hosted SMTP or Android/iOS association or signed applications. Those
acceptance checks remain open. No hosted project, real mailbox or product
deployment was used.
