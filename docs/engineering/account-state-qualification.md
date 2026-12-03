# Provider-imposed account suspension

An operator of the **disposable provider only** temporarily suspended one of two
synthetic verified accounts. The real Identity API denied its password login,
protected session read with an already-issued bearer, and refresh. Login emitted
the same error as a nonmatching password; no credential or account data appeared
in the denials. The unrelated account kept access and could renew. After the
fixture operator cleared the suspension, fresh sign-in returned access for the
same verified principal.

This is evidence of Identity honoring the provider's account state, not an
Identity administrator API, an enrollment workflow, or an account-wide permanent
revocation guarantee. It does not establish the behavior of old credentials
after a suspension has been cleared. Tenant-membership suspension is a separate
existing control; hosted operator permissions and workflows remain open. No
provider configuration or real account was changed.

Reference: Supabase Auth commit `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT;
commercial reference in [AGENTS.md](../../AGENTS.md)). The admin update is in
`internal/api/admin.go` (`b141ebee71ac438c46e4f8847f311701e497a13f`), bearer
validation checks account state in `internal/api/auth.go`
(`c9840bf9a30eb8215ea3fb48ffe74e60062f7612`), and renewal checks the same state in
`internal/tokens/service.go` (`6cf445cf119011a036cf8e3166329918aa91cceb`). Identity
relies on the existing provider and adds no runtime behavior or permission.

Build the backend and run
`bash scripts/qualify-email-change-loopback.sh --qualify-api-account-state`
with the approved disposable tools. Only a disposable operator credential and
synthetic loopback mailboxes are used; the fixture never prints credentials.
