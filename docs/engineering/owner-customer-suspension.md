# Optional owner-operated customer suspension and restoration

IDs 98, 99, 102 and 104. `IDENTITY_OWNER_CUSTOMER_SUSPENSION=false`
keeps both API routes absent unless explicitly enabled. This is a
reversible security hold for an eligible verified first-party customer,
not customer self-service, tenant suspension, deletion, billing
cancellation, or a support impersonation feature.

The caller must have fresh Supabase-verified owner TOTP. The database
checks the current owner and active first-party AAL2 session again.
The exact customer ID is required. This workflow excludes privileged
accounts, unverified or deleted users, SSO users, already restricted
provider accounts, and active organisation owners from new suspension.
No broad account lookup or real account operation is included.

`GET /owner/customers/:id/suspension` audits and reports only the minimal state.
`POST` requires explicit `SUSPEND_CUSTOMER` or `RESTORE_CUSTOMER` confirmation.
Restoration also requires the exact current suspension ID. It cannot
remove an unrelated provider ban or overwrite an intervening provider
state change. An unconfirmed write is not retried by the API; inspect
the state before acting again.

Suspension, revocation and required actor/subject audit are one
transaction. Supabase remains the sole authority and reads its own
ban field. An Identity hold also blocks new provider session inserts
until explicitly restored. The stored finite provider horizon is
compatible with the provider's timestamp type and does not cause
automatic Identity restoration. Restoring removes only the exact
managed hold and deletes subject sessions again, requiring fresh sign-in.
It does not restore old session or refresh records. Products that validate
JWTs without checking active sessions retain their separate revocation
and qualification obligations.

Reviewed Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`:
`internal/models/user.go` (`661c206670d4d62f3092c513282b695faa7a1926`),
`internal/api/auth.go` (`c9840bf9a30eb8215ea3fb48ffe74e60062f7612`),
and `internal/api/token.go` (`2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`).
Supabase owns the ban field and cascading refresh-token/session relation.
No upstream code was copied. Existing Identity owner lookup, session
revocation and recovery hold patterns were reused.

The full disposable PostgreSQL suite and in-process HTTP tests verify
fresh authorization, exact confirmation, protected roles and organisations,
external-ban separation, audit rollback and safe response handling.
`bash scripts/qualify-email-change-loopback.sh --include-api-owner-suspension`
passed against disposable real Supabase Auth, Identity API, PostgREST and
Mailpit. The synthetic customer could not sign in, reuse its bearer or
refresh while held; old credentials stayed revoked after restoration.
Fresh sign-in returned the same principal and the peer remained unaffected.
Operator UI, self-service, and hosted/product activation remain separate.
