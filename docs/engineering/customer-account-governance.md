# Customer account governance

## Eligibility and guardian consent

The operator-owned `identity_account_eligibility_policy` has no default row.
Before activation, obtain the authorized jurisdiction rules, adult/minor
classification, guardian verification method, time limits and retention.
Keep the underlying evidence in the approved custody system. Identity stores
only account binding, policy version, expiry, revocation and evidence digests.
Product inputs and user-controlled profile metadata never submit an
eligibility decision.

A separately controlled database operator uses
`identity_record_account_eligibility` after verifying the decision and,
for a minor, a separate guardian authorization. For a new account pass the
hash of the exact lowercase email and an empty account ID. Supabase account
creation binds that approval once to the canonical new account. For a
previously confirmed account pass the exact account ID and current email
hash. An adult-only policy denies the minor classification even when a
guardian receipt exists. Provision a new policy version and its evidence
before replacing the applicable version. Expiry, revocation, or a policy
version change blocks new and renewed Auth sessions and protected Identity
API access for the affected customers. Independent owner and admin
authorization remain separate. Product-specific child protections and
verified guardian-evidence intake require the approved product and legal
contract.

## Reversible account holds

Enable the owner restoration endpoint before enabling
`IDENTITY_CUSTOMER_DEACTIVATION` or `IDENTITY_CUSTOMER_SOFT_DELETION`.
Both are disabled by default. A verified customer calls
`POST /account/deactivate` with `confirm: "DEACTIVATE"` or
`POST /account/soft-delete` with `confirm: "SOFT_DELETE"`. Supply the
current `password` and the configured `captchaToken`, if required. The host
must await the exact state and clear its application session on a confirmed
hold. The atomic operation rejects privileged identities, stale sessions,
provider bans and active organisation owners. It preserves account and
product data, blocks new sessions and revokes existing sessions. Product hosts
must enforce the usual active-session contract.

Restore only through the existing owner-managed workflow with fresh TOTP,
the exact customer and the inspected hold ID. Existing provider bans cannot
be cleared by this workflow. Neither reversible hold initiates billing or
product erasure. Permanent customer deletion still requires its existing
ownership, billing, product receipts and password checks. An operator cannot
turn a reversible hold directly into hard deletion.

## Enterprise password expiry

Enable the documented Supabase Password Verification Attempt hook and retain
Auth database event logging. An authorized operator can enroll exact
customer accounts in `identity_enterprise_password_expiry` with the approved
maximum age. Set an initial change timestamp only from verified canonical
evidence. A missing or expired timestamp denies new password sign-ins and
protects API access. Customers can still use the established verified
provider password recovery flow. A committed Auth password-change event
renews the timestamp. A login, token refresh, or password cost rehash does
not. Privileged identities remain under the independent owner recovery and
fresh TOTP boundaries. Product hosts must check Identity session state
before granting protected product access.

## Retention

An authorized operator can configure post-expiry grace and pause state for
`signup_waitlist`, `unbound_eligibility` and `password_risk` in
`identity_transient_retention_policy`. Run
`identity_apply_transient_retention(dataset, limit)` from the authorized
database operator role. Calls purge only inactive rows past the applicable
grace period and return a count. Audit archives, bound age/guardian records,
and product-owned data remain subject to their own separately authorized
retention and hold policies. No schedule or new production job is installed.

## Reference and verification

The commercially established MIT Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` under AGENTS.md owns signup in
`internal/api/signup.go` (blob `7399723da1b9dc64397089d81a1bcb3d6bb7a12c`),
the session and refresh record in `internal/models/sessions.go` (blob
`73211613e5be4436fa4ab8b2fb690f19021f8f60`), password mutation in
`internal/api/user.go` (blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`) and
audit in `internal/models/audit_log_entry.go` (blob
`bf4f2754314a32c2bf06db90c1af1298294408b1`). Its bounded retention model in
`internal/models/cleanup.go` (blob `27d52adc4bd550590b7990d8ef86aad6590e6a35`)
informs the operator cleanup. Identity reuses its existing independent
suspension and session gates. No upstream source was copied.

The HTTP fixture exercises exact confirmation and failed proof cleanup. The
mandatory PostgreSQL workflow applies the actual migrations to a disposable
provider-shaped database and exercises protection, restoration, expiry and
retention. Hosted and product activation remain independent qualification.

## Independently signed eligibility evidence

The operator can run `npm run import-guardian-evidence -- --verify trust.json age.json age.sig guardian.json guardian.sig` (omit the guardian pair for adult evidence). Signatures are raw Ed25519 signatures over exact UTF-8 payload bytes. Age classification and guardian authorization for a minor require different independently controlled trust keys. Both attestations bind the canonical HTTPS Auth issuer, policy version, exact lowercase email digest, account UUID or null before signup, issuance and expiry. Guardian authorization also binds the age evidence digest; the shorter validity applies. Raw identity documents and birth dates are not accepted.

Use `--apply` only from the separately authorized operator with IDENTITY_ELIGIBILITY_ISSUER, IDENTITY_ELIGIBILITY_POLICY_VERSION and IDENTITY_ELIGIBILITY_DATABASE_URL set. Database TLS validation is required. No new grants or default policy activation. This verifier authenticates attestations, not the real-world identity of a guardian. Issuers, lawful age classification, evidence custody, revocation and product-specific protection and retention remain to be approved. Existing database eligibility admission and session enforcement are reused. The original verifier follows Identity's signed migration evidence pattern; the canonical Supabase reference for the account/session boundary is recorded above. No upstream code copied.
