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

The reusable React `IdentityAuth` form and headless `createIdentityAuth`
client accept a `requestCaptcha(action)` callback. The Flutter
`IdentityAuth`, `IdentityNativePasskeys` and `IdentityScreen` accept the
equivalent `RequestIdentityCaptcha`. A host can pass its callback as a
prop or constructor argument and run its approved challenge for each
action. Return a fresh opaque provider token for that submission. If the
callback throws or returns an invalid value, Identity never sends the
protected request. The callback receives only the action, without account
identifiers or credentials. A retry after a response, including retrying
account deletion after acknowledging store billing, asks for a new proof.

The web integration follows the locked Supabase SDK
`@supabase/supabase-js` 2.117.1 / `@supabase/auth-js`
`src/GoTrueClient.ts` (MIT). The Flutter integration follows the locked
`gotrue` 2.27.3 archive (MIT), `lib/src/gotrue_client.dart`, checksum
`cca816226824160e40d149816fd89740cc64dda1eaa3d9161e334330b18bba89`.
Supabase Auth's router does not apply this challenge to OTP redemption,
refresh, PKCE code exchange or social redirect initiation. Those flows
keep their existing controls.

## Required-proof boundary in disposable Auth

Run `bash scripts/qualify-email-change-loopback.sh --qualify-provider-captcha-required`
with the pinned disposable binaries. This mode enables the provider's
CAPTCHA requirement only in the temporary loopback Auth instance. It
sends no proof and uses no real verification secret. The Auth source
above rejects a missing proof before calling any CAPTCHA verifier.

Disposable signup, resend, password recovery, email-code and password
sign-in requests returned the provider's missing-proof rejection. No
credentials were returned and no fixture mail was sent. This complements
the separate Identity API transport test that forwards an opaque proof
without displaying it; neither test contacts a CAPTCHA verification
service, proves a valid challenge, installs a widget, enables a hosted
project or qualifies an installed product.
