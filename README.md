# TrillionAI Identity

TrillionAI Identity is the user authentication component embedded in TrillionAI products. It supports email and password registration, verification, sign-in, password recovery, and session handling. Products supply their own screens, callback URLs, and access rules. Supabase Auth is the shared account and session authority.

## Embed Identity

| Product | Entry point |
| --- | --- |
| React | `@trillionai/identity-web/auth` exports the reusable account forms and password recovery form. |
| TypeScript | `@trillionai/identity-web/client` exports a headless client for products with their own interface. |
| Flutter | `package:trillionai_identity/trillionai_identity.dart` exports the headless authentication client. |

Use the source packages from this repository. The web exports require a bundler that handles TypeScript and TSX. Supply each product's existing Supabase client configured with the shared project URL and publishable key. Register that product's verification and recovery callback URLs in Supabase and configure PKCE and email confirmation. Keep service-role keys on the server.

### React

```tsx
import { IdentityAuth } from "@trillionai/identity-web/auth";

<IdentityAuth
  supabase={supabase}
  verificationUrl={new URL("/verified", window.location.origin).href}
  recoveryUrl={new URL("/reset", window.location.origin).href}
/>;
```

To offer passwordless email registration, pass `requestEmailRegistrationCode`
to `IdentityAuth`. The callback receives `{ email, captchaToken? }` and submits
it to the host's configured Identity API at `POST /auth/passwordless/register`.
After validating the API's neutral acknowledgement, return `{ ok: true }`. For
failures, return `{ ok: false, status }`. For a delivery timeout, return
`{ ok: false, status: 0, timedOut: true }` so a code that arrives can still be
entered. The form verifies the code with the supplied Supabase client, so the
host's auth subscription observes the resulting session. Omitting the
callback leaves email-code registration out of the form.

Subscribe to the supplied Supabase client's auth events in the host application. After the SDK reports `PASSWORD_RECOVERY`, pass its session to `createPasswordRecovery(supabase, session)` from the headless client. Keep that recovery object for the flow and pass it to `IdentityPasswordRecovery` as the `recovery` prop. Custom recovery screens can call its `updatePassword` and `revokeSessions` methods in sequence and retry revocation if it fails. The headless TypeScript client exposes the same sign-in, registration, email and session operations for custom forms.

### Flutter

```dart
import 'package:trillionai_identity/trillionai_identity.dart';

final auth = IdentityAuth(
  supabase: supabase,
  verificationUrl: verificationUrl,
  recoveryUrl: recoveryUrl,
);

await auth.signIn(email, password);
```

Initialize the Supabase client once in the product and configure its app links and recovery route. Subscribe to `auth.sessionChanges` for sign-in, sign-out, token rotation, and recovery events. Pass the current password recovery event to `auth.completeRecovery` when saving a new password. Supabase's SDK handles provider session persistence.

### Phone signup and sign-in

Products that use phone-only customer accounts can call `signUpWithPhone`
and then `verifySmsCode` with the same number and its SMS code. Call
`signInWithPhone` for password sign-in, or `requestSmsSignIn` followed by
`verifySmsCode` for an existing account. Pass numbers in international format.
Supabase owns code delivery, expiry, verification, and session issuance.

In the selected Supabase Auth project, enable Phone Auth, require phone
confirmation and configure an SMS provider before offering these flows.
If the product calls the Identity API, its operator must also set
`IDENTITY_ALLOW_PHONE_ONLY=true`. Email verification still applies to accounts
with an email address, admins, owners, and email-addressed invitations. The
existing password-change and deletion routes still require password proof.
Products using a signup-domain allowlist must keep its email requirement in
mind before enabling phone-only signup.

### SMS verification for a signed-in account

On web and Flutter, call `requestPhoneVerification` with the user's phone
number in international format. Keep the returned confirmation function for
the product's SMS code screen, and call it with the entered code while the
same session remains active. Supabase sends and verifies the code. Check the
provider response before treating the number as confirmed. With secure phone
change enabled, Supabase may require another code. The product must enable
and configure SMS delivery in its Supabase Auth project.
The existing email-confirmed signup and sign-in flows still apply.

### Multi-factor authentication

The headless clients expose the provider's TOTP enrollment, factor list, assurance level, and challenge verification. Use the assurance level and verified factors to render the product's MFA prompt. Enforce assurance for protected resources in the product server and database policies.

### Social sign-in

Enable the desired Google, Apple, or Facebook connections in the host
product's Supabase Auth project and register the product's exact HTTPS
callback. In TypeScript pass `social: { providers, redirectTo }` to
`createIdentityAuth` and call `signInWithSocial(provider)`. Check the
provider error before navigating to the returned URL. In Flutter pass
`SocialSignInConfiguration` to `IdentityAuth` and open the URL returned by
`signInWithSocial`. Use the host's existing PKCE callback and account
authorization. Supabase controls signup, identity linking, and session
issuance for these connections.

### Enterprise SAML sign-in

For a product with a Supabase SAML connection, pass
`saml: { providerId, redirectTo }` to the headless TypeScript
`createIdentityAuth` client and call `signInWithSaml()`. Supply the provider
UUID and exact registered HTTPS callback from trusted product configuration.
Navigate to the URL returned by Supabase after checking for a provider error.
In Flutter, pass
`SamlSignInConfiguration(providerId: providerId, redirectTo: callback)` as
`saml` to `IdentityAuth` and open the URL returned by `signInWithSaml()`
in the browser. Use the product's existing PKCE callback handling. The product must enforce
tenant membership and privileged MFA on protected resources.

### Callbacks and server authentication

Use the provider SDK's automatic PKCE callback handling, or call `exchangeCallbackCode` once from a manually handled callback route. For a Supabase email template that sends a token hash to a product route, call `verifyEmailLink` with the purpose selected by that route. The callback parameters do not control product navigation. Token-hash verification is an alternative to PKCE code exchange for email flows whose templates are configured for it.

Product servers can call `verifyAccessToken` with the request bearer to
resolve the user through the configured Supabase Auth project. For first-party
Identity sessions, send that same bearer to a guarded Identity API endpoint
such as `GET /account/profile` before authorizing protected product requests
that require Identity session enforcement. Identity checks the provider
session is still active, confirmed contact and applicable MFA assurance. A
failed, timed-out or unavailable check denies access. Keep the Identity API
origin and Supabase issuer in trusted server configuration. Apply the
product's own account, tenant, role and resource permissions to the
provider-verified subject on the server.

For cross-domain OAuth clients, follow the [OAuth token integration](sdk/typescript/README.md)
and use only tokens intended for the product resource server. The first-party
Identity API rejects OAuth client tokens. Product-specific revocation
behavior must be qualified before relying on immediate cross-product logout.
Client session state is for presentation and navigation.

## Source and qualification

Identity reuses the password-authentication implementations from the [Supabase reference](https://github.com/Anselm04/Supabase-Source-Code-Reference) with product-supplied clients and callbacks. See the [web source notices](web/src/vendor/supabase/NOTICE.md) and [Flutter source notices](flutter/third_party/supabase/NOTICE.md).

The repository includes a qualification and integration harness. Run `bash scripts/qualify-local.sh` with the [pinned toolchain](docs/LOCAL_QUALIFICATION.md). Configured email delivery and native callbacks require environment-specific acceptance. Products that need cross-domain OAuth can separately use the [PKCE integration](sdk/typescript/README.md).

For current engineering evidence, external activation dependencies and the
TestLab preflight, see the [Generation 1.0 handover](docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md).
The [earlier engineering handover](docs/engineering/completion-handover.md) remains historical.

Original code copyright © 2026 TrillionAI Tech. Third-party code retains its applicable license.


## Workload authorization qualification

Machine and agent access must be individually attributable, scoped and revocable where supported. These requirements reduce the impact of shared credentials. Evaluate emerging workload authorization specifications for maturity and compatibility before adoption; independently test negative access cases. This is a qualification requirement, not a claim of current support.

Qualification is tracked through the [TestLab independent testing requirements](https://github.com/Anselm04/TrillionAI-TestLab/blob/main/docs/TECHNOLOGY_INTELLIGENCE_QUALIFICATION.md). Existing implementation and test evidence must be reconciled before claiming completion.
