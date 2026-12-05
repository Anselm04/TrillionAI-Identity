# Provider audit fixture reconciliation (requirement 87)

Identity's own audit ledger and Supabase Auth's ledger cover different events.
Reconcile a minimal, **disposable-test-only** provider database projection
against independently recorded test outcomes. This offline check does not query
a provider, verify the authenticity of input files, or mark a passing synthetic
run as configured-provider acceptance.

Use three separate JSON files:

- `trust.json`: `issuer` (exact HTTPS Auth URL ending in `/auth/v1`),
  `runId` (UUID), and `evidenceMode` (`synthetic` or `configured_test`),
  established by the operator before running the test.
- `observations.json`: the same binding, `version: 1`, and `cases`. Each case
  has `scenario`, `outcome`, `actorId` (a separate disposable user per case),
  and `fromMs`, `toMs` (UTC epoch milliseconds, half-open interval, at most
  10 minutes). Register the time window before the action and capture the
  actual outcome in the test harness, not from the provider log. Complete
  case setup before the window. Reuse of a fixture actor is rejected.
- `provider-projection.json`: the same binding, `version: 1`,
  `source: "provider_database_projection"`, and `rows`. From committed
  `auth.audit_log_entries` for the fixture actors only, project `id`,
  `payload.actor_id` as `actorId`, `created_at` in UTC epoch milliseconds as
  `createdMs`, and `payload.action` as `action`. Use the union of the case
  windows. Do not accept a capped or partial database extraction; the tool
  accepts at most 1,000 rows. Do not provide raw provider request logs, names,
  email addresses, IP addresses, user agents, traits, tokens, or credentials.

| Scenario | Independently observed outcome | Expected provider event |
| --- | --- | --- |
| `verified_email_signup` | `email_confirmed` | `user_signedup` |
| `password_login` | `session_issued` | `login` |
| `password_update` | `password_changed` | `user_updated_password` |
| `recovery_requested` | `request_observed` | `user_recovery_requested` |
| `totp_enrollment` | `pending_factor_created` | `factor_in_progress` |
| `totp_verification` | `aal2_observed` | `verification_attempted` |
| `logout` | `session_revoked` | `logout` |

The harness must observe provider state appropriate to each case: for example,
confirm the newly created session on login, inspect AAL2 after TOTP, check
provider session invalidation after logout (not merely removal on the client),
and confirm a password change using provider state or a later fresh sign-in.
Perform any later corroboration outside the recorded action window. A recovery
request is not delivery or a completed password reset. A verification event by
itself is not evidence of AAL2. An external provider log emitted before commit
is not a committed row and cannot substitute for the projection.

From `backend`, using the checked-in dependency lock:

```sh
node --import tsx scripts/reconcile-provider-audit.ts trust.json observations.json provider-projection.json
```

The report includes only evidence class and case statuses. It exits nonzero
on missing, ambiguous or invalid evidence. Before relying on a configured-test
result, independently establish where both artifacts came from and preserve the
original evidence in the authorized store. If the configured provider does
not expose committed fixtures with these semantics, keep that gate open; do
not relabel external logs, enable database storage, or switch providers to
satisfy the script. This does not cover rejected actions, password reset
completion, refresh, passkeys, cross-product outcomes, or witness operation.

## Reference and qualification

Target baseline `d5f7423854347ad0d2f72e610f51fc9a20e686c6`. Inspected
Supabase Auth commit `de07a71a7245e11076c5cc385afd6cd55b71ef76`
(`LICENSE` MIT blob `56e5196da51c5c380aaf322bba4bc853e8b68805`;
commercial evidence tracked in AGENTS.md). Exact source:

- `internal/models/audit_log_entry.go` blob `bf4f2754314a32c2bf06db90c1af1298294408b1`:
  event names, actor projection, separate external logging and optional database storage.
- `internal/api/verify.go` `90708b9efd374de55dca7c11c6e0727f8bd12afd` and
  `internal/api/mail.go` `c29f62e18c4123e5860cf063dfe30149b21c2987`:
  confirmation and recovery semantics.
- `internal/api/token.go` `2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`,
  `internal/api/user.go` `f96b174ef7fcc1df90660aed9eb7ada6858840f8`,
  `internal/api/mfa.go` `ff1264c21aed0d227227ed72fc86e4b3c998f87d`, and
  `internal/api/logout.go` `310b7c0d60688fff3d62ca73b2c71b616c88b882`:
  audited provider operations.

Identity consumes the contract, not upstream source code. No live provider
settings, credentials, deployment, or database writes are involved.

## Offline HTTP failure evidence

Identity's backend completion-audit calls now have a four-second deadline.
A database rejection or expired deadline withholds login credentials, personal
export and other success responses. The API returns `audit_unavailable` with
an `unconfirmed` operation outcome. It does not retry the write, since a
timed-out audit request may have committed. A password update can already have
succeeded in Supabase Auth before the Identity audit deadline. Do not
automatically retry or assume rollback based on this response. Confirm external
outcomes separately.

Source baseline `022eff6773d5f191a6eba0f59f13c34c4a67b453`.
The pinned Supabase Auth audit model above writes provider and local records
through different boundaries, and the pinned `logout.go` demonstrates that
session scope depends on the resolved provider session. Identity preserves
its separate completion record and existing success/error semantics; it does
not change provider state or try to compensate with broad session revocation.
The actual Express routes are tested with a disposable loopback server and
fixture provider: audit rejection withholds tokens/export, and a stalled
write after password change observes an actual abort and emits one sanitized
503 without retry.

## CI fixture process bounds

The source-only merge of #142 exposed a test-runner timeout, not a provider
reconciliation result mismatch: the three CLI fixture launches shared the
default five-second Vitest budget in a busy CI job. The same unchanged branch
passed on rerun. This test now awaits each bounded child and checks actual CLI
exit status and sanitized output. A timeout, killed process, overflow or
failed launch cannot count as an expected negative result. The longer test
budget is confined to this one three-command CLI test.

Reference-first: examined Node.js v22.23.5 `lib/child_process.js` (SHA-256
`77f27adef6b921c2986dfc45680b824e8ddf4664ad2c6bcf1fcca07c66f2f74c`)
and LICENSE (SHA-256
`c738ae413cf561f174e34f6961f8ca458aae2369a73640dda6234c629b98bcc4`).
Use the official async `execFile` timeout and process/error result instead of
copying its implementation. This is the Node runtime already used by the
repository's commercially operated GitHub Actions runner. Only synthetic test
fixtures and no runtime Identity or provider settings changed.

## Offline password-recovery audit qualification

Run `bash scripts/qualify-email-change-loopback.sh --include-recovery-audit`
with the fixture's pinned local PostgreSQL, GoTrue, Mailpit and PostgreSQL client
binaries. This mode runs separately. It uses the actual web recovery client and
an isolated, loopback-only database and mailbox. The database connection is
read-only and returns only two counts for a dedicated synthetic account.

Before requesting recovery, both event counts must be zero. After the request
and again after the HTTPS callback produces the account's recovery session, the
committed audit log must show one recovery request and no password update.
After resetting, the old password and prior session are rejected and the new
password signs in to the same account. Only then does the fixture require
exactly one committed password update and one request for that account.
Missing or duplicate events fail this qualification. A password-update audit
entry alone does not identify how the account reached the update endpoint.

Reference inspected before implementation: Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, MIT license, commercial evidence
in AGENTS.md. The exact `internal/api/mail.go`, `internal/api/verify.go`,
`internal/api/user.go` and `internal/models/audit_log_entry.go` blobs listed
above distinguish the request, token redemption and committed password update.
This fixture uses those event contracts without copying upstream code.
Destination baseline `a0964c480a241a009e9577b55d6750d2be091916`; the loopback
run with the pinned GoTrue binary (SHA-256
`4191255f0c4a5b17101b168d70f48622f053b9f4ec7e546f71e3c51aec9f9d24`)
passed the recovery and both email-change confirmation orders. It does not
prove hosted provider capture, external delivery or witness and retention
operation.
