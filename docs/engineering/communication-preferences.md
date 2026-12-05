# Optional account communication preference (ID-097)

Identity stores a single customer-controlled preference for optional account
email updates. New and existing accounts with no saved choice are **off**.
Only the signed-in account can read or change its own value. The app presents
the current confirmed value before editing and requires an explicit save.
A failed or unconfirmed write requires a reload before another change.

This setting does not govern password reset, verification, account security,
or other necessary transactional messages. It does not enable email delivery,
enroll a customer in a marketing list, or authorize another product to send
mail. No delivery integration is in this change.

## Contract and storage

- `GET /account/communication-preferences` returns
  `{"optional_email_updates":false}` when there is no saved setting.
- `PATCH /account/communication-preferences` accepts only a JSON boolean
  named `optional_email_updates` and confirms the stored value. Extra
  fields, including any claimed account ID or security-mail switches, are
  rejected. The API verifies the account and session, and the setter
  rechecks that exact active session in the database.
- A stored change and its account-scoped audit event commit together.
  An identical repeat does not duplicate the audit. The preference row
  cascades when the provider account is deleted, independently of retention
  for the existing audit log.
- The existing private, no-store export includes the caller's preference.
  A store outage does not masquerade as an opt-out or return a partial export.

The migration must be installed on an explicitly authorized environment
before using this API version. The merge does not apply it anywhere. The
web and Flutter surfaces reuse existing session continuity. Flutter hosts
can mount the exported widget per account session with their existing
authenticated Identity API adapter. Existing products were not modified.

## Qualification and reference

The pinned disposable stack runs
`bash scripts/qualify-email-change-loopback.sh --include-api-export`.
It verifies authenticated opt-in and opt-out, the independent second
account, strict input, a private export, and one audit per actual change.
PostgreSQL qualification covers service-only privilege boundaries,
mismatched, expired and revoked sessions, idempotence, audit rollback,
and preference removal after account deletion. Web parsing and Flutter
widget fixtures cover loading and confirmation boundaries. The strict-loopback mounted Chromium fixture
(`--include-mounted-magic-link`) also verifies off by default, no mutation
without an explicit save, durable opt-in and opt-out after reload, reload
required after a forced uncertain response, and isolation when a second
account signs in and when it signs out. The provider, database, API,
mailboxes, TLS certificate and browser profile are all disposable. Hosted,
installed-device and real optional delivery acceptance remain separate.

At Identity baseline `dcad131aa61e6fa46be84e93f35d3461b72e6a8f`, reviewed
the owner Appwrite reference `9aa1f4aef4ad25b0f9d49fd9b309f037bfcab22d`
(BSD-3-Clause; paying-customer evidence in AGENTS.md). Its account
`Prefs/Get.php` blob `344a9120fdcd402a40ebc5637269e2f495bac16e` and
`Prefs/Update.php` blob `8958b94877d9afcb111ba934b2044bb60c372796`
resolve the target server-side and bound preference changes. Identity
uses a typed, narrower shape and the existing Supabase account/session
boundary; no upstream code or generic preference JSON was copied.

### Require the completed response

The reference web and Flutter clients now require the endpoint's HTTP 200
and one boolean field before adopting or confirming a preference. A
generic accepted response or an unrelated field is not a saved state.
A missing acknowledgment requires reloading; it does not automatically
retry the write or claim that nothing changed. Account export parsing,
transactional audit and required security messages are unchanged.

Reference: Supabase Auth MIT `de07a71a7245e11076c5cc385afd6cd55b71ef76`,
`internal/api/user.go` blob `f96b174ef7fcc1df90660aed9eb7ada6858840f8`,
returns an explicit successful status with the completed user resource.
Identity retains its own single field and uses the existing route's 200
response; no upstream code copied.
