# Optional customer SMS MFA (ID-063)

The existing Supabase project owns phone-factor enrollment, message delivery,
verification and the resulting session. This factor is separate from phone
signup, phone confirmation and first-factor SMS sign-in. All Identity controls
for this product option default disabled.

The API accepts the provider-verified `mfa/phone` assurance only for a customer
with a verified phone factor and without an enrolled verified TOTP factor.
If both are present, complete the existing TOTP challenge. Owner and admin
actions still require independently verified fresh TOTP. Provider AAL2 with
first-factor OTP or a different MFA method does not satisfy the SMS boundary.

## Embed in a product

1. Obtain approval for the SMS provider, the customer population, consent,
   supported destinations and any delivery cost. Configure phone-factor enroll
   and verify on the approved Auth project and its send-rate and expiry rules.
2. Set `IDENTITY_CUSTOMER_SMS_MFA=true` on the Identity API and pass
   `enableSmsMfa: true` to the Web or Flutter SDK.
   Enable these together only where the host displays the SMS challenge. The
   reference account UI continues to present TOTP.
3. Enroll using `mfa.enrollSms(session, phone)` on Web or
   `enrollSmsMfa(session, phone)` on Flutter. The Identity API's pending `/me`
   receipt supplies `mfa_required: true`, `mfa_factor_type: "sms"` and the exact
   `mfa_factor_id` for sign-in with an existing factor. Before displaying an
   enrollment confirmation or sign-in screen, bind the receipt to the same
   active session used by the SDK.
4. Start delivery only on explicit user action. Call
   `mfa.requestSmsChallenge(session, factorId)` or
   `requestSmsMfaChallenge(session, factorId)`, then submit the entered code to
   the returned verifier. Request a new challenge for an expired or previously
   submitted code. Recheck `/me` before displaying private account data.
   Preserve the TOTP flow whenever the API returns the existing authenticator
   receipt. Follow the provider's rate and resend outcomes.

## Source and checks

The commercially operated, MIT-licensed Supabase Auth reference pinned in
`AGENTS.md`, `de07a71a7245e11076c5cc385afd6cd55b71ef76`, has phone-factor
enrollment and one-use SMS challenge/verification in `internal/api/mfa.go`
(blob `ff1264c21aed0d227227ed72fc86e4b3c998f87d`). `internal/models/factor.go`
(blob `faa35c936d97fbb90b171d5f63c05d19d655461a`) emits `mfa/phone` distinctly
from TOTP and first-factor methods. Identity uses the pinned provider SDKs and
its own verified-token guard. No provider source is copied.

`backend/test/customer-sms-mfa-http.test.mjs` exercises synthetic server
assurance and owner denial. The Web and Flutter client fixtures exercise the
factor and challenge transport without sending messages. TestLab must verify
actual provider enrollment, delivery, expiration, replay and rate policy,
including devices and each enabled host. Hosted configuration is unchanged.
