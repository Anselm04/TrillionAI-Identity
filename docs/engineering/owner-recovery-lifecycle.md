# Owner recovery credential lifecycle

Requirements ID-070 (lost factor recovery) and ID-101 (support-assisted recovery)
share the independently authorized owner lockout ceremony. The existing
[completion register](current-requirements.json) and
[checkpoint](engineering-checkpoint.json) track both requirements.

At `d36aa856503c69aeeb3c348a2fd05046b0ac45e0`, the ceremony migration stores
enrollment generations, challenges and single-use proof receipts.
`backend/src/owner-recovery-record.ts` verifies both signatures while holding the
stored challenge and current enrollment. The existing customer and non-owner
reset paths retain their owner exclusions. There is no supported operator
operation for enrollment, credential rotation or revocation, or challenge
issuance. Direct table writes have no lifecycle audit or expected-generation
check. Owner enrollment and safe factor replacement remain open.

## Reference inspection

Appwrite's BSD-3-Clause
`src/Appwrite/Platform/Modules/Account/Http/Account/MFA/Challenges/Update.php`
in the owner's reference tree `9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`, blob
`1f6e8744717780b4fbacf3b3022798b08307f921`, uses a transactional user lock
before consuming an MFA challenge. Appwrite documents a paying customer in
its [Creators Mind case study](https://appwrite.io/blog/post/customer-story-creators-mind).
Identity reuses the transaction and expiry principles with its existing
operator-side PostgreSQL boundary and independent Ed25519 proofs.
No upstream code was copied.

## Operator procedure

Use a separately controlled database operator session in the authorized
environment. The normal Identity API, service role, and Supabase Auth role
have zero execute grants on the lifecycle functions. Confirm the current
owner UUID and the exact configured Supabase Auth issuer independently.
An operator must verify custody and proof of possession for both public
keys against the approved enrollment record. Treat the issuer and evidence
digest as controlled inputs from that record. Keep private keys and
signature custody with their respective people.

1. Obtain the owner's approval of the independent custodian and the operator
   authorized to administer the ceremony. Verify the public keys are distinct,
   independently held Ed25519 keys. Use the 32-byte raw public keys in
   lowercase hex. Record who approved the enrollment in the independently
   retained operator evidence before enrollment.
2. After authorization to apply
   `supabase/migrations/20261205120000_identity_owner_recovery_lifecycle.sql`,
   use parameterized SQL to call
   `identity_set_owner_recovery_enrollment(owner_uuid, NULL, owner_public_hex, approver_public_hex)`.
   A successful result is the active generation UUID. A null result means
   the state or keys did not qualify. Capture the resulting audit event using
   the independent [audit checkpoint procedure](audit-checkpoint-01.md).
3. For an approved rotation, call the same function with the existing
   generation UUID and the new key pair. A key retained in its current role
   can stay. Replaced or revoked keys cannot be reused or moved between roles.
   When replacing a custodian, establish the replacement's independence and
   retain the approval evidence before executing the change. A rotation
   revokes the old generation in the same transaction.
4. For revocation or owner transfer, call
   `identity_revoke_owner_recovery_enrollment(owner_uuid, generation_uuid)`
   with the exact active generation and retain its audit event. This also
   permits cleanup of a demoted account's enrollment. Verify revocation before
   later restoring an owner's role. Following complete revocation, enrollment
   requires a fresh key pair.
5. To prepare a case, use
   `identity_issue_owner_recovery_challenge(owner_uuid, generation_uuid, issuer, evidence_sha256)`.
   The operator verifies the returned challenge against the evidence shared
   with the two holders. Its deadline is 15 minutes from the database clock.
   Use the existing separately signed transcript and
   `recordVerifiedOwnerRecoveryProof` to record proof against this challenge.
   A retry of a credential change must first read the current generation if the
   transaction outcome is unknown.

## Verification and remaining dependency

The existing ceremony fixture and the lifecycle regression passed against
disposable PostgreSQL 17.5 (PGlite). The new regression covers default grants,
non-owner rejection, stale generation, key reuse, custody role separation,
superseded challenges and rollback on audit failure. In Node, the 14 existing
proof and operator transaction tests passed, as did the backend typecheck and
build. The normal PostgreSQL CI job also runs the lifecycle regression.

Owner recovery requires approved custodians, live enrollment and retained
activation evidence. The original proof-only receipt remains distinct
from a replacement authorization.

## Provider-verified replacement in an isolated session

IDs 070 and 101. The follow-on migration
`20261206120000_identity_owner_factor_replacement.sql` implements a bounded
replacement in one previously established, first-party Supabase AAL1
session. The signed challenge commits to the exact session, owner and
project. The independently controlled operator remains the only caller
with database privileges. The application and Auth service roles receive
no execute grant on the operator commands.

1. The claimant signs in through Supabase with their existing first
   factor and gives the operator the resulting session ID. Keep the bearer,
   refresh token and password in the claimant's own client.
2. In an independently controlled operator environment, set
   `IDENTITY_OWNER_RECOVERY_ISSUER` to the project's canonical HTTPS Auth
   issuer and `IDENTITY_OWNER_RECOVERY_DATABASE_URL` to its authorized
   operator connection. The CLI uses certificate-verified TLS. Run
   `backend/node_modules/.bin/tsx backend/scripts/replace-owner-factor.ts`
   from the repository root and provide a JSON request on standard input.
   An `issue` request has `action`, `ownerId`, `enrollmentId`, `sessionId`
   and `evidenceSha256`. It returns the exact challenge for independent
   offline signing.
3. Each holder checks the issuer, owner, session ID, evidence and expiry
   against their own trusted record. Verify that the returned
   `evidence_sha256` is SHA-256 of the UTF-8 string
   `trillionai.identity.owner-factor-replacement.v1:<lowercase session UUID>:<evidence SHA-256>`.
   The existing owner-recovery Ed25519 transcript uses this committed
   digest. Submit a `start` request with `challengeId`, `ownerSignature`
   and `approverSignature` as lowercase hex. Starting consumes the proof
   in the same transaction as the audit, removal of old TOTP factors and
   revocation of other sessions. The ordinary Identity session guard and
   new Supabase session issuance stay closed for this account.
4. On that same held client session, use Supabase's standard TOTP
   enrollment, challenge and verification operations. The operator
   never sees the TOTP seed. The claimant verifies the new authenticator
   before giving the operator the new factor ID. A `finish` request with
   `challengeId` and `factorId` succeeds only for the factor Supabase
   verified on the held session. It deletes all of the account's sessions,
   retains the verified replacement, and removes the hold atomically with
   the audit. The claimant signs in normally with the new factor.
5. A timeout never enables regular sign-in. With the same still-active
   AAL1 session, issue and sign a fresh challenge to renew its opportunity
   to verify. If that session is gone, the hold stays closed for authorized
   operator incident recovery. The ceremony never opens enrollment on a
   newly authenticated, unapproved session.

This path applies to TOTP-only owner MFA. Supabase's issuer behavior and
the configured environment's Auth schema and permissions must be
verified in TestLab before applying the migration to a shared provider.
External product services that only check JWT expiry still need their
existing session-revocation contract.

Supabase Auth revision `0725a1d90cd9fbbb2a26f3baf18afd400a436f66` (MIT),
`internal/api/auth.go`, `internal/api/mfa.go` and
`internal/models/sessions.go`, provides the existing-session check,
TOTP verification and session/factor linkage. The Appwrite owner
reference and revision above supply the current-enrollment lock and
single-use pattern. No replacement access token or TOTP is generated by
Identity. Disposable PostgreSQL 17.5 verified the transition, expiry,
replay, account scope, permissions and actual Ed25519 proofs with rollback
on audit failure. Fifteen targeted TypeScript tests, the backend build and
operator script typecheck passed. The PostgreSQL fixture is in the regular
disposable CI job. Hosted Auth qualification and actual independent
custodian enrollment remain pending.

### Read-only diagnosis of an existing hold

An independently authorized operator can use the same certificate-verified
CLI with `{"action":"status","ownerId":"<uuid>","challengeId":"<uuid>"}`.
It binds the request to the exact owner, current challenge and configured
issuer. The result is a single status, never a provider identifier, password,
factor seed, bearer or proof receipt. Nothing is changed.

- `waiting_for_verification`: the isolated first-party AAL1 session is
  still present and the challenge window has not ended.
- `expired_same_session_only`: do not use a different session. Any renewal
  must use the existing independently signed, same-session ceremony.
- `verified_factor_pending_completion`: the held session is linked to a
  verified TOTP factor. The existing finish command independently rechecks
  it; a status result never authorizes completion.
- `incident_hold`: the provider session or recovery authority is not
  usable. Preserve the hold and hand off to the authorized incident process.
  Never remove safeguards as a workaround.
- `no_matching_hold`: nothing matched this exact request; this is not
  confirmation of normal access or of successful recovery.

No application or Auth service role can execute the status function.
It uses the same existing operator boundary, with no added provider or HTTP
endpoint. Source references: Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/models/sessions.go` (blob `73211613e5be4436fa4ab8b2fb690f19021f8f60`)
and `internal/api/mfa.go` (blob `ff1264c21aed0d227227ed72fc86e4b3c998f87d`).
The Identity query uses the same owner/session-bound factor semantics as
the already-qualified completion command; no upstream code was copied.
An actually lost held session remains an incident, not an automated
recovery path. Hosting, custody, and incident exercise remain separate.

### Disposable provider-backed owner replacement

The existing loopback harness can exercise the real pinned Auth process
and disposable PostgreSQL instead of inserting a verified factor by hand:

```sh
npm run build --prefix backend
bash scripts/qualify-email-change-loopback.sh --qualify-owner-factor-replacement
```

Use the existing pinned local Auth, PostgreSQL, PostgREST and Mailpit
binaries. The fixture creates two synthetic accounts and ephemeral Ed25519
keys, calls the production proof verifier, and uses the provider's regular
TOTP enrollment and verification on the exact held session. It checks
that new owner sessions cannot be issued during the hold, that the
verified TOTP does not lift the hold before authorized completion, and
that only the verified replacement survives completion. Ordinary owner
access again requires fresh MFA; another account stays unaffected and
the two start/completion audit events are recorded. No credential material
is logged. This does not qualify configured/hosted Auth, separate operator
custody or real enrollment. The fixture provisions none of those.
