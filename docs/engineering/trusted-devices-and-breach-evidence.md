# Trusted devices and verified breach evidence

## Trusted devices

The device API remains off until `IDENTITY_TRUSTED_DEVICE_LIFETIME` is set
to the approved lifetime in seconds (one hour to 90 days). It recognizes
a previously enrolled public key after normal Identity authentication. It
does not issue a sign-in credential or replace any factor. Use a dedicated
product installation key, keep its Ed25519 private key under the platform's
protected storage, and retain the returned device ID with that key.

1. As an authenticated customer with fresh TOTP, send the raw Ed25519 public
   key in base64url as `public_key` to
   `POST /account/trusted-devices/challenge`.
2. Sign the exact returned UTF-8 `message` with that key. Send the base64url
   signature and `challenge_id` to `POST /account/trusted-devices/verify`
   under the same session. Keep the returned `device_id`.
3. To recognize a device after a later ordinary sign-in, use that ID as
   `device_id` in the challenge request and complete the new proof. Sign
   only challenges obtained from the configured Identity origin under the
   current session; ignore any public or out-of-band requests to sign.
4. List and revoke through `GET /account/trusted-devices` and
   `DELETE /account/trusted-devices/:id` under the current customer
   session. Revocation invalidates outstanding recognition proofs.

The proof binds the configured provider, account, session, one-use challenge
and operation. The API never receives private key material or device
fingerprints. Each tenant integration still applies its own authorized
session and data-access gates. TestLab must qualify platform key storage
and host integration before activation.

## Verified credential-breach signals

Enable only an approved source in `identity_credential_breach_sources`
after agreeing how evidence identifies the exact canonical account and how
the independent operator verifies it. Submit its exact evidence digest,
observed timestamp, source and account to `identity_record_credential_breach`
from the independently authorized database operator role. This role
verifies the input before it is recorded. The database checks the source,
maximum age, subject and replay consistency, then captures one audit
event. Application roles cannot submit a breach signal. Do not transmit
passwords, hashes of passwords or raw breach datasets. The approved audit
consumer can route the event for investigation or coordinated rotation.
No external feed is enabled and no account is automatically suspended.

## Source references and tests

The commercially established, MIT-licensed Supabase Auth reference in
AGENTS.md is `de07a71a7245e11076c5cc385afd6cd55b71ef76`. The challenge
lifecycle in `internal/models/webauthn_challenge.go` (blob
`df9833f90cdd1995650a9910123764a4aa27cf03`) and scoped use in
`internal/api/passkey_authentication.go` (blob
`6967d3f0a530b5e133e14f4f568f626a6a354efa`) established the
partitioned, expiring one-use pattern. Identity uses a separate advisory
device registry and the existing verified account and audit boundaries. No
upstream source was copied. The HTTP fixture signs a real Ed25519 challenge
and rejects invalid signatures and replay; PostgreSQL checks revoke, scope,
expiry and independent evidence intake.

## Independently consenting customer recovery contacts

Enable `IDENTITY_CUSTOMER_RECOVERY_CONTACTS=true` only with the shared
rate store and an approved invitation and review workflow. The target
must be a separate verified Identity customer. The requester sends the
contact's address to `POST /account/recovery-contact/invite` and privately
shares the returned opaque invitation. Keep it out of logs, public URLs
and analytics. The recipient signs in to their own verified account and
sends the invitation to `POST /account/recovery-contact/accept`. The server
binds the authenticated email to the invitation. Both parties retain the
non-secret `request_id` for later contact operations.

The enrolled contact may ask for an operator review through
`POST /account/recovery-contact/request-review/:id`. The recorded request
identifies its exact subject for the existing operator review process.
Either party can revoke the relationship through
`DELETE /account/recovery-contact/:id`. The contact cannot access the
other account, reset a credential, disclose data or approve their own
recovery. A request is evidence for an operator, and the usual recovery
ceremony still governs every authentication change. Existing verified
contact, password recovery, independent owner and MFA recovery flows remain
active. The isolated SQL fixture checks invitation expiry/replay boundaries,
mismatched recipients, independent requests and revocation.
