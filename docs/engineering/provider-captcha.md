# Supabase CAPTCHA token transport

IDs 022 and 079. The Identity HTTP authentication endpoints did not forward
host-supplied CAPTCHA proofs. With provider CAPTCHA enabled, protected
Supabase Auth requests need the proof from the client that handles the
challenge. Without this transport, a valid challenge cannot be presented
through those Identity API paths.

Inspected MIT-licensed Supabase Auth commit
`0725a1d90cd9fbbb2a26f3baf18afd400a436f66` in `internal/api/api.go`
and `internal/api/middleware.go`. Its signup, resend, OTP, password recovery and
password grant routes call `verifyCaptcha`, which reads
`gotrue_meta_security.captcha_token` and performs verification. The refresh
and PKCE grants are exempt there. Supabase commercial evidence is in AGENTS.md.
Also checked the locked `@supabase/auth-js` client's `GoTrueClient.ts`
request builders. Identity uses the existing provider contract.

A host that completes a challenge can send the fresh opaque proof as
`captchaToken` in the existing JSON body of registration, verification
resend, email-code or link initiation, password login and password recovery.
The password check for password change or account deletion also accepts
it. An owner requesting an assisted customer recovery email can send the
same optional field after completing their own challenge. The API rejects
malformed proofs without contacting Auth. It retains the existing neutral
delivery and error behavior and never returns the proof. Supabase verifies
each submitted token under the Auth project's policy.

Before enabling CAPTCHA, choose an approved provider in the target
Supabase Auth project and connect its challenge on each participating host.
Keep the CAPTCHA verification secret in Supabase and use the approved
public site key in the host. A self-hosted project configures
`SECURITY_CAPTCHA_ENABLED`, `SECURITY_CAPTCHA_PROVIDER` and
`SECURITY_CAPTCHA_SECRET` on Auth. Verify each affected form can obtain a
fresh proof and qualify it in the disposable or authorized test environment
before changing hosted policy. This includes hosts that call Supabase
directly rather than routing through the Identity API.

The HTTP fixture failed before the change because the signup request
dropped the proof. It now checks proof propagation across the six public
routes, omission when no proof is supplied, malformed proof rejection,
neutral errors and account deletion's password proof. The account HTTP
suite separately verifies password-change and owner-assisted recovery
transport. No provider was enabled or contacted by the fixture. End-to-end
challenge rendering, configured provider verification and device acceptance
remain open.
