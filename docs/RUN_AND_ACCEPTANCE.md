# TrillionAI Identity — local run and acceptance

This is an implementation branch, **not** a production-certified authentication system.
No Fly.io, Twilio or other paid infrastructure has been activated.

## Architecture
- ONE Supabase Auth project acts as the identity provider for apps that choose to use it.
- **Shared identity is not automatic cross-domain single-sign-on**. The same verified account can sign in to participating apps, but seamless login across unrelated websites needs separately qualified OIDC/SSO redirects and client registration. Do not claim SSO is working solely because the Supabase project is shared.
- A common Supabase `user.id` identifies users. Each product must maintain its own tenant/data authorization boundaries.
- Customer signup requires email confirmation. Phone/SMS is **not required**.
- Owner identity is assigned **only after personal signup, email confirmation and verified TOTP enrollment**.
- Customer data, billing and deletion must be supplied as real app-specific hooks. Missing hooks fail closed; no dummy success responses.
- Password reset is performed through Supabase's verified recovery session, never by simply submitting an arbitrary logged-in JWT to a service-role password reset endpoint.
- Normal password changes require the current password and a verified account session; other sessions are revoked after the change.
- Account deletion in a multi-product identity system must coordinate **every linked product**, not just one app. Missing hooks deny deletion instead of orphaning data or silently continuing direct billing.

## Initial setup (real credentials are private)
1. Configure Supabase Auth → Email: Require email confirmation. Configure secure email change and TOTP MFA.
2. Configure an actual production-capable outbound SMTP service and its SPF/DKIM/DMARC records.
3. Configure the Auth Site URL and redirect allowlist. For web, include `http://localhost:5173/verified` and `http://localhost:5173/reset` for local testing. Production must use HTTPS.
4. Run the reviewed migration at `supabase/migrations/20261113000000_identity_core.sql` in the correct Supabase project; **do not apply it to another product's database without assessing existing tables.**
5. In `backend`, copy `.env.example` to `.env` and enter real values privately; never commit the service-role key. In `web`, copy its `.env.example` and enter only public keys.
6. From `backend`: `npm install && npm run check && npm test && npm run build && npm run dev`.
7. From `web`: `npm install && npm run check && npm run build && npm run dev`.
8. From `flutter`: `flutter create --platforms=android,ios,web .` if native runner files do not exist; `flutter pub get && flutter analyze && flutter test`. Create a local `identity-public.json` object with `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `IDENTITY_API_URL` and the registered callback settings needed by your runner. Use only public client settings. Check and run against that same file:
   `dart tool/check_public_auth_config.dart identity-public.json && flutter run --dart-define-from-file=identity-public.json`
   Use the same preflight before packaging a reference build. Do not override the validated key with a separate compiler argument. See [Flutter public-key boundary](engineering/reference-flutter-public-key-boundary.md).
   In debug builds only, the Android emulator can reach a local API via `10.0.2.2`; iOS simulator and Flutter web can use the appropriate loopback address. Profile and release builds require an explicit `IDENTITY_API_URL` HTTPS origin without a path, query, fragment, or credentials. Protected and public API calls do not follow redirects. This is separate from Supabase configuration and [hosting qualification](engineering/flutter-api-https.md).
9. Register app-link/Universal-Link handlers before mobile email/recovery callback testing. On Android/iOS this includes native platform configuration and an associated hosted link. Without this, mobile email links may not return to the app.
10. Owner bootstrap **only after the owner personally registers, confirms email, and enrolls authenticator MFA**:
    `cd backend && npm run assign-owner -- YOUR_VERIFIED_UUID YOUR_VERIFIED_EMAIL`.
    This is a privileged local operator operation with the service-role key. Never call it from a public route.
11. For a product using public-client OAuth, follow the [OAuth SDK setup and registration reconciliation](../sdk/typescript/README.md).

## Required acceptance tests — all must pass with real configured services
- From a registered product, begin PKCE sign-in, sign in on Identity, complete MFA when prompted, and allow access. Confirm the product receives and exchanges the code only once. Repeat with Deny and confirm the product receives an access-denied callback without a code. Repeat after prior consent and after resetting the session.
- New registration, valid confirmation link, expired link, resend and login-before-confirm denial.
- Wrong-password and unknown-email non-disclosure, rate limiting, logout and refresh.
- Password recovery opened from genuine email; recovery completion cannot be achieved with arbitrary existing access token.
- Email change requires confirmation; other identity stays unchanged until verified.
- Authenticator enrollment and challenge; verified AAL2 required for owner/admin routes.
- Customer, admin and owner role separation including direct API attempts to call privileged endpoints.
- Profile and account export with actual product data.
- Subscription cancellation with provider-confirmed status; Apple/Google subscriptions clearly direct to store management.
- Customer-initiated deletion with password reauthentication, confirmed direct billing cancellation and actual product cleanup; previously valid session denied afterward.
- Mobile app links, Android and iOS builds, Flutter analyzer, web build, Node.js typecheck and tests.
- Outage responses, tampered tokens, denial of service, audit protection and secure backup/rollback.

## Operational constraints
- Neither paid hosting nor SMTP was provisioned here.
- This repo's billing, export and deletion hooks intentionally reject incomplete integrations.
- Platform-specific login callbacks, packaging and full native runner files remain unqualified until Flutter native projects are generated and analyzed.
- Dependency lockfiles must be generated and committed from a trusted development environment before a release.
- Do not report production readiness until local and live integration acceptance tests pass.
- There is no final approval to integrate with AppForge or switch its identity provider.

### Native callback configuration

For the Flutter reference client, profile and release builds require both `AUTH_VERIFICATION_URL` and `AUTH_RECOVERY_URL` as exact HTTPS links. Invalid URLs or an incomplete pair stop startup before Auth initialization. Debug builds can still use the legacy `AUTH_REDIRECT_URL` if neither explicit link is supplied. The reusable Dart package exports `AuthCallbacks` so host code can validate the pair before creating its `IdentityAuth` client.

Each host product owns its Android application ID and signing certificate, Apple team and bundle ID, and domain. Set Android verified App Links and the domain's `assetlinks.json`; set the iOS Associated Domains entitlement and the domain's `apple-app-site-association`. Use matching paths in the operating-system association configuration and the Supabase redirect allowlist. Verify cold start and warm start separately on each platform using a configured test account and actual verification and recovery emails.

Generate the platform artifacts locally with
`python3 scripts/generate-native-auth-associations.py product-links.json output-directory`.
Use a new output directory and supply the actual product settings in `product-links.json`:

```json
{
  "verification_url": "https://auth.product.example/verified",
  "recovery_url": "https://auth.product.example/reset",
  "android_package": "com.example.product",
  "android_sha256_fingerprints": [
    "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00"
  ],
  "apple_team_id": "AB123CD456",
  "apple_bundle_id": "com.example.product"
}
```

Replace the illustrative fingerprint with the SHA-256 fingerprint of the certificate that signs the distributed Android app. For Google Play App Signing use the app signing certificate. Merge the generated intent filters into the product's existing callback activity and the generated entitlement into its existing entitlement plist. Preserve any existing host associations when merging the generated `.well-known` documents. The Android association applies to the host, while the manifest limits the app to its exact callback paths. iOS enforces the exact paths in its association document. Serve both association files over HTTPS without redirects. Add the generated redirect URLs to the same Supabase project used by the product.

The offline regression `python3 scripts/test-native-auth-associations.py` checks the generated association, manifest, entitlement, and URL boundaries. For device acceptance, inspect Android's associated links with `adb shell pm get-app-links <package>` and verify that a signed iOS build has the generated Associated Domains entitlement. From a fresh install, open both links once with the app stopped and once with it already open. Confirm that a genuine verification email verifies the intended account, a recovery email enters recovery for that same account, and a link to a different host or path remains outside the app.

### Linked product cleanup barrier

The product-erasure migration adds a per-account dependency registry and an evidence receipt for each released dependency. An authorised server-side integration must register the Identity user UUID and product identifier before creating a linked product account. Partners must agree on the ownership check, their own deletion and retention rules, and the meaning of a verified erasure receipt before activating the integration. Retain the returned dependency UUID in the product's lifecycle process for retries.

Identity's readiness and account deletion routes check pending dependencies before billing cancellation. A database foreign key also rejects hard deletion of the shared Auth account while a registered dependency exists. After independently verifying product cleanup and retention obligations, a trusted service operator records the SHA-256 digest of the product's immutable erasure evidence through `identity_record_product_erasure`. The dependency release, receipt, and audit event are atomic. Retrying an identical receipt succeeds and a conflicting receipt fails. Never share the Identity service-role credential with a product frontend or an untrusted product service. The receipt stores the opaque dependency UUID and digest, with no user ID or product payload.

This barrier covers registered links. Existing product accounts require an authoritative backfill before treating it as complete cross-product coverage. This migration does not backfill or erase data in other repositories or services.

#### Import signed product evidence

The product authority exports the existing Supabase user UUIDs for its linked accounts. Identity never joins accounts by email address or assumes a product without a batch has no accounts. An operator supplies a trusted public key file with exactly `product` and `publicKeyPem` fields. The public key must be the approved Ed25519 key for that product. Keep its private key in the product's approved key store.

An evidence payload is UTF-8 JSON with `version: 1`, `kind`, `product`, `issuer`, `issuedAt`, and `expiresAt`. Use UTC timestamps and a maximum lifetime of 24 hours. The issuer is the exact configured Supabase Auth URL ending in `/auth/v1`. An `account-mapping` payload additionally contains a unique `batchId` UUID and `userIds` containing up to 1000 distinct provider account UUIDs. An `erasure-receipt` payload instead contains `dependencyId` and the lowercase hexadecimal `evidenceSha256` for the product's retained evidence.

Sign the exact payload bytes as a detached raw Ed25519 signature. From `backend`, check the signature and issuer offline before an approved import:

```sh
npm run import-product-evidence -- --verify-only https://PROJECT.supabase.co/auth/v1 trusted-product.json payload.json signature.bin
```

For an erasure receipt, append the path of the reviewed cleanup artifact to
the command. The operator tool checks that the file's SHA-256 matches the
digest signed by the product. Keep the artifact in the approved operational
record. The tool reads it locally and sends only its signed digest to the
registry. The check establishes that the reviewed bytes match the receipt.
The product remains responsible for verifying what its cleanup covered.

Before any approved mapping import or erasure receipt, use the independently
controlled operator environment. Set `IDENTITY_PRODUCT_EVIDENCE_ISSUER` to the
canonical HTTPS Auth issuer and `IDENTITY_PRODUCT_EVIDENCE_DATABASE_URL` to
the authorized operator database connection. Run the importer without
`--verify-only`, supplying the trust file, payload and detached signature.
For an erasure receipt, also provide the local reviewed artifact. The CLI
verifies the evidence before using certificate-verified TLS to record it.
An imported mapping adds links only. A matching erasure receipt may release
its exact hold. The application service may check a hold but cannot add
unverified mappings or release holds. Treat an unconfirmed response as
unconfirmed and check the current registry before retrying. Apply migrations
or operate on real accounts only after separate approval.

Source review: the owner Appwrite deletion reference (BSD-3-Clause, blob `5fd307a9585997330c4ee693c476c25cd2baebb0`) checks project-owned membership dependencies. This importer keeps product identity mapping scoped to provider user UUIDs under the existing Identity erasure barrier and uses Node's Ed25519 implementation.

### Optional provider signup domain restrictions

The managed signup domain migration adapts the owner Supabase project's
Before User Created hook example (Apache-2.0, blob
`ea5657f60e386ba8f73d25e4690c305c6de6a4d0`). With no configured domains,
the function preserves the provider's normal signup behavior. A deny entry
blocks that exact domain during account creation. Once an allow entry is
configured, a new account needs an exact allow match. Domains use lowercase
ASCII with internationalized names in their ASCII DNS form.

During an approved rollout, configure the approved allow and deny rows and
choose `public.identity_before_user_created` under **Authentication → Hooks →
Before User Created** in the Supabase project. This function covers new users
on the routes for which Supabase invokes that hook. Existing users and later
email changes remain under the existing provider policy. Confirm an allowed
and denied signup in a disposable or approved test project before enabling it
for any product account.

### Verify a complete product mapping export offline

A product can sign a `mapping-inventory` packet with the same `version`,
`product`, `issuer`, `issuedAt`, and `expiresAt` fields as a mapping batch.
Set `accountCount` to the number of distinct Identity accounts in the full
export. List each signed account-mapping batch in `batches` with its `batchId`
and `evidenceSha256` for the exact payload bytes. A verified empty export uses
`accountCount: 0` and an empty batch list.

Put the batch payloads and detached signatures in one directory as
`<batchId>.json` and `<batchId>.sig`, using lowercase UUIDs. From `backend`, run:

```sh
npm run verify-product-mapping -- https://PROJECT.supabase.co/auth/v1 trusted-product.json inventory.json inventory.sig ./batches
```

The verifier confirms every batch declared by the product, checks the
distinct account count, and prints totals only. It does not import the
mapping. The product authority must generate the export from its real,
complete records and coordinate new account links during the backfill.

### Owner-assisted password recovery

An owner with fresh TOTP can request recovery for a customer with a verified
email and an existing password by calling
`POST /owner/customers/<user-id>/password-recovery` with their bearer token
and an empty JSON object. Supabase sends the reset link to the verified
address on the account. The API returns a neutral acceptance response.
The database records the actor and customer before the delivery attempt.
This audit event records authorization. It does not confirm delivery.
The customer's existing password and sessions remain active until the
customer completes recovery or the owner separately requests session revocation.

For an approved rollout, allowlist the exact HTTPS
`https://identity.example/reset/assisted` URL for the Identity web app,
serve the web app on that path, and adapt the Password Recovery template.
Use your real deployment origin in this example:

```html
{{ if eq .RedirectTo "https://identity.example/reset/assisted" }}
  <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">Reset password</a>
{{ else }}
  <a href="{{ .ConfirmationURL }}">Reset password</a>
{{ end }}
```

Disable email-provider link rewriting for recovery messages. The assisted
route receives the token in a URL fragment so it does not reach the web
server. It removes the fragment from the address bar and waits for the user to
confirm before redeeming it with Supabase. Enable
`IDENTITY_OWNER_EMAIL_RECOVERY=true` after configuring the template and
redirect. In a test project, verify delivered links, scanner-safe viewing,
single-use redemption, expired links, a clean browser, and existing
self-service recovery before enabling the production setting.
