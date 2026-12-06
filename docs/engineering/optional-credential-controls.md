# Optional credential controls

## Customer username sign-in

Set `IDENTITY_CUSTOMER_USERNAME=true` with the existing shared rate store
and apply the customer username migration. Identity exposes no public
availability endpoint. A verified customer can claim one canonical name
with `PUT /account/username` and a body containing `username`, `password`
and an optional `captchaToken`. The request requires the current bearer and
provider password proof. Names are 3–32 ASCII characters and start with a
letter. Uppercase input is normalized. Claiming one's own name again is
idempotent. Customer rename and username-at-signup are separate requirements.

Send `username`, `password` and the configured CAPTCHA proof, if required, to
`POST /auth/login/username`. Keep the proof, password and returned tokens out
of logs. Bind the response to the host's current sign-in attempt. The payload
uses the existing sign-in token shape. Continue with the same Supabase
session storage and Identity account/MFA checks used by email sign-in.
Resolving a name stays private, always reads that customer's current confirmed
email, and is rate limited. A wrong password, unknown name or mismatched
provider account receives a generic credential denial. The route cannot
select a privileged account. This option adds an alias to the canonical
Auth principal and does not create a separate credential or identity store.

## Password lockout and suspicious session detection

Install `identity_password_verification_attempt` as the approved Supabase
Password Verification Attempt hook. The optional singleton
`identity_password_risk_policy` is empty on installation. An authorized database
operator can set a failure window, a password failure threshold and limited
lock duration, and an independent alert threshold. Existing sessions and
alternate sign-in methods remain intact. The provider still verifies every
password. Lockouts do not extend when someone retries during the lock; they
expire without human action. The provider returns the ordinary invalid
credential error even for valid proof presented during a lock.

A committed Auth session issued following a configured number of recent
failures creates a private `account_session_after_password_failures` audit
event. This is a bounded suspicion signal and can include an alternate
authentication method. The event has one account ID and no password, IP,
credential material or user agent. Integrate with the authorized audit
consumer for alerts. An operator can purge expired transient risk rows with
`identity_purge_expired_password_risk(limit)`. The policy does not choose
a legal audit schedule or automatically export evidence.

## Customer recovery codes

Set `IDENTITY_CUSTOMER_RECOVERY_CODES=true` only where the pinned Auth
project supports recovery code enrollment and verification and the product
handles one-time code display. Ordinary customer accounts with fresh TOTP
can call `GET /account/mfa/recovery-codes` for status, `POST` to generate,
`POST /regenerate` on the same path to rotate, or `DELETE` to revoke.
Show newly issued codes only in the active account view. Store them only
under the customer's control.

At the customer TOTP prompt, a host can send one `code` to
`POST /account/mfa/recovery-codes/verify` using the current AAL1 bearer.
Use the resulting access and refresh credential pair only for the verified
current sign-in, then check `/me` again. Supabase owns rate limiting,
single-use redemption and the code verifiers. Identity rechecks the exact
provider principal, first-party session, active session and recovery AMR.
Recovery codes cannot administer their own set or satisfy privileged TOTP,
and cannot authorize independent owner recovery. Never replay an uncertain
mutation automatically.

## Reference and verification

Reviewed the commercially operated, MIT-licensed Supabase Auth reference
`de07a71a7245e11076c5cc385afd6cd55b71ef76` already identified in AGENTS.md.
`internal/api/token.go` (blob `2ce8ddc4c16df482dcda6b43f4c9c8e65a358b35`)
and `internal/hooks/v0hooks/v0hooks.go` (blob
`ddc2e693504fa2a239b702db4c8d1ba5c5e0170b`) provide the authoritative password
hook input and outcomes. `internal/models/user.go` (blob
`661c206670d4d62f3092c513282b695faa7a1926`) keeps Auth lookup scoped to the
verified provider account. `internal/api/recovery_codes.go`, `internal/api/api.go`
and `internal/models/factor.go` define the provider code lifecycle, HTTP
contract and recovery AMR. Identity uses these contracts and its existing
session/role guards. No upstream source was copied.

The targeted HTTP fixture passed locally with synthetic provider responses.
The mandatory PostgreSQL job runs the policy and alias boundary fixtures.
Hosted hook operation, enabled provider codes, alert delivery and actual
product presentation remain TestLab work.
