# Identity engineering and qualification checklist

Evidence baseline: [`b7ad8af`](https://github.com/Anselm04/TrillionAI-Identity/commit/b7ad8af39f01c5f8fa9d7fd96f180278e4d2a5e9);
[merged-main offline CI](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47011620145)
passed. This is a working checklist, not a production-readiness claim. It
tracks the original 135 IDs in the [capability register](../authentication-capability-register.md).
Issue #124 supersedes the old scope holds. Use the [current register](current-requirements.json)
and [checkpoint](engineering-checkpoint.json) for current status. This checklist
preserves the earlier trace and qualification leads.
Use the [historical evidence ledger](requirements-135-evidence-ledger.csv) and
[current fixture evidence](identity-acceptance-evidence.md) for code and test leads.
An unchecked row is not a claim that the feature is absent. Broad CI passing
does not, by itself, prove a specific requirement.

- **Trace**: verify scope, current source and specific tests at the reviewed revision.
- **Partial**: preserve exercised behavior and resolve the stated open coverage.
- **Open engineering**: verified work remains in approved scope.
- **Scope hold**: no new implementation without a change to approved scope.
- **Qualified**: mark only with revision, code location, exact test result and
  evidence for every applicable boundary. Keep live acceptance separately explicit.

## Work order and closure rules

1. Work unblocked, in-scope source and offline verification first. If a PR is
   waiting for CI, advance another unblocked trace; do not reopen completed work.
2. Merge only qualified changes. Check exact-head CI, final main CI and the
   affected rows. Continue to the next open requirement.
3. Close only when every approved source requirement and applicable
   qualification is accounted for with evidence. Record scope exclusions and
   genuine external blockers distinctly. Do not infer a production pass.
4. No AppForge changes, scope expansion, expenditure or infrastructure
   deployment. Do not mutate a live provider to establish offline evidence.

Exact build inputs are scoped to their independently built component where
the workflow proves ownership. A change to `web/vite.config.ts` reopens web
and mixed reviews, plus any uncertain scope. Explicit dependencies, other
Vite config paths, shared CI, and provider migrations remain conservative.

## External acceptance, separate from source engineering

- **Independent owner recovery authority** (70, 101): owner-approved custody and
  enrollment are required for activation. Do not invent a custodian or accept
  owner-only approval. The separate, default-unenrolled [factor replacement
  ceremony](owner-recovery-lifecycle.md) was qualified with disposable PostgreSQL.
  Configured Auth acceptance and authorized incident recovery if the held
  session is lost remain separate.
- **Provider mail, SMS, redirects and federation**: use only authorized test
  configuration; record provider and host evidence rather than counting fixtures as live.
- **Signed device and hosted product callbacks** (127, 130): require approved
  signed Android/iOS builds and matching hosted link associations. Do not modify AppForge.
- **Authoritative product lifecycle evidence** (100, 121–123, 135): mapping,
  erasure, export, retention and billing need verified product-owned artifacts.
- **Provider/host operating evidence** (128, 131): actual environment and alert
  delivery must be verified separately; offline readiness is not a live check.

## Requirement-by-requirement queue

| ID | Requirement | Status | Next evidence or action |
| --- | --- | --- | --- |
| 1 | Email/password signup | Partial | Actual disposable registration and verified login passed. [Evidence](api-signup-resend-qualification.md); hosted and signed-device journeys remain open. |
| 2 | Username signup | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 3 | Phone signup with SMS verification | Partial | Phone flow fixtures; approved configured-provider delivery still not exercised. |
| 4 | Social signup Google Apple Facebook | Partial | Social initiation tested; provider consent, linking and callback not fully qualified. |
| 5 | Magic link | Partial | [Mounted opt-in email-link flow](email-sign-in-link-qualification.md) passed with disposable Identity API, real Auth and same-browser PKCE. Numeric sign-in stayed separate; hosted and device acceptance remain open. |
| 6 | Email OTP | Partial | Disposable Auth numeric delivery/redemption passed. [Web and Flutter feedback](email-template-qualification.md) have offline tests; hosted delivery, rate behavior, and mounted device journeys remain open. |
| 7 | Passkeys | Partial | [Mounted web enrollment, sign-in and removal](passkey-browser-qualification.md) passed. The [Flutter host adapter](native-passkey-adapter.md) passed SDK fixtures. Hosted relying party, host wiring and signed-device acceptance remain open. |
| 8 | Local biometric unlock | Partial | [Opt-in native account view lock](native-local-unlock.md) binds approval to the same foreground provider session. Host OS prompt, real signed apps and device acceptance remain open. |
| 9 | Anonymous account and conversion | Partial | [Protected account, refresh and password issuance checks](guest-account-boundary.md) keep guest credentials out of verified account authorization with disposable-provider evidence. Disposable provider conversion preserved the same verified account. Reference guest creation/conversion entry points and installed product acceptance remain open. |
| 10 | Invite-only signup and waitlists | Partial | [Opt-in exact account admission](signup-admission.md) uses the existing Auth hook and preserves provider email verification and domain controls. [Private opt-in waitlist intake](signup-waitlist-intake.md) is bounded and cannot grant admission. [Opt-in web request form](signup-waitlist-web.md) tested in a mounted browser. [Audited owner review listing](signup-waitlist-owner-review.md) is bounded. [Explicit approve or decline API](signup-waitlist-owner-decision.md) preserves provider verification, domain policy and audit. [Private owner web review screen](signup-waitlist-owner-web.md) qualifies read-only paging and separately gated explicit decisions. [Opt-in Flutter intake](signup-waitlist-native.md) uses the same contact-only endpoint. [Disposable end-to-end qualification](signup-waitlist-owner-decision.md#integrated-disposable-qualification) verified intake through separately confirmed signup. Installed policy, signed-device and hosted acceptance remain open. |
| 11 | Availability checks without enumeration | Partial | [Neutral registration receipt](registration-privacy-boundary.md) verified for the provider’s duplicate outcome. No public existence lookup added; raw provider and hosted behavior remain open. |
| 12 | Input validation | Partial | [Signup checks](password-storage-qualification.md#new-password-minimum-unicode-parity-12) cover 12 Unicode code points and 72 UTF-8 bytes on web, Flutter and API. Broader and configured journeys remain open. |
| 13 | Versioned terms/privacy consent | Partial | [Policy receipt storage](versioned-policy-receipts.md): Version-bound storage and default-off API tested with disposable Auth. [Optional web review](policy-receipts-web-review.md) presents digest-bound literal text and explicit distinct actions. [Optional Flutter review](policy-receipts-native-review.md) uses the same digest-bound explicit action. Approved publication and installed acceptance remain open. |
| 14 | Age and parental consent | Trace | Current source and tests still need tracing; absence not established. |
| 15 | Welcome and onboarding | Partial | [Mounted verified web onboarding](web-verification-onboarding.md) passed signup, confirmation, guarded first steps and sign-out. [Flutter guide](native-account-first-steps.md) has an offline widget fixture; signed-device and hosted product acceptance remain open. |
| 16 | Email verification | Partial | Disposable API rejects sign-in until a synthetic email verification reaches the exact HTTPS landing. [Evidence](api-signup-resend-qualification.md); hosted and rendered callbacks remain open. |
| 17 | Resend verification | Partial | Disposable API keeps resend cooldown and eligible delivery responses neutral, verifies link delivery after cooldown. [Evidence](api-signup-resend-qualification.md); hosted mail remains open. |
| 18 | Single-use expiring links | Partial | Disposable Auth enforces configured recovery-link expiry and single use; [evidence](password-recovery-qualification.md#link-lifetime-and-use-once-boundary-18-59). Other link classes and hosted acceptance remain open. |
| 19 | Phone SMS OTP | Partial | Phone flow fixtures; approved configured-provider delivery still not exercised. |
| 20 | Disposable email blocking | Partial | A synthetic configured-deny domain is rejected by the actual disposable Auth signup hook. A maintained domain list and hosted enforcement remain open. |
| 21 | Duplicate account prevention | Partial | Disposable confirmed account rejects replacement via duplicate signup and preserves the original principal. [Evidence](api-signup-resend-qualification.md); configured production policy and other account types remain open. |
| 22 | CAPTCHA | Partial | [Identity proof transport and disposable Auth missing-proof rejection](provider-captcha.md) are verified. Hosted activation, valid challenge verification and installed widget/device acceptance remain open. |
| 23 | Optional KYC | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 24 | Domain restrictions | Partial | Disposable Auth denied configured-deny and unlisted domains and confirmed signup only for the configured allow domain. Hosted enforcement remains open. |
| 25 | Email/password login | Partial | Signup request and validation fixtures; verify configured email journeys. |
| 26 | Username phone social magic link passkey login | Partial | Passwordless initiation tested; separately verify provider redemption and enabled login modes. |
| 27 | Generic credential errors | Partial | Embedded password denial remains neutral. [Flutter feedback](api-signup-resend-qualification.md#flutter-password-sign-in-when-the-provider-cannot-be-reached) distinguishes outages and throttling in offline tests; other paths require trace. |
| 28 | Remember me | Partial | [Mounted browser preference](browser-session-preference.md) preserves the shared default and supports tab storage; reload, new-tab isolation, and sign-out passed against disposable Auth. [Optional native startup storage](native-session-preference.md) keeps sign-in in memory without weakening protected PKCE; hosted and signed-device acceptance remain open. |
| 29 | Safe redirects | Partial | PKCE, consent, OAuth provisioning and SAML initiation tested. [Disposable OAuth](managed-oauth-local-qualification.md#disposable-oauth-consent-and-pkce-32-83) denies without exchange, approves with one exchange, and consumes the SDK transaction. Hosted callbacks and applicable federation remain open. |
| 30 | Protected pages | Partial | [Mounted reference web app](protected-pages-qualification.md) keeps protected controls hidden for password-only MFA sessions, opens them after verified MFA, and clears both tabs on sign-out. Hosted product and signed-device acceptance remain separate. |
| 31 | QR login | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 32 | OIDC/SAML SSO | Partial | [Local managed OAuth registration and revocation](managed-oauth-local-qualification.md) passed with the real provider. [Disposable consent and PKCE](managed-oauth-local-qualification.md#disposable-oauth-consent-and-pkce-32-83) passed, including [disposable signed ID-token issuance](managed-oauth-local-qualification.md#disposable-openid-signature-and-claims). Hosted issuance, product callbacks and applicable federation remain open. |
| 33 | Entra ID and LDAP integration | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 34 | Session records | Partial | Session binding, inventory, refresh and revocation exercised; real cross-device behavior remains. |
| 35 | JWT access tokens | Partial | Session binding, inventory, refresh and revocation exercised; real cross-device behavior remains. |
| 36 | Access and refresh tokens | Partial | Disposable Identity denies expired access and restores only the same active session on verified refresh. [Evidence](session-expiry-qualification.md#expired-access-at-the-identity-api-36-37-38); hosted and cross-device behavior remain open. |
| 37 | Refresh flow | Partial | Disposable Identity denies expired access and restores only the same active session on verified refresh. [Evidence](session-expiry-qualification.md#expired-access-at-the-identity-api-36-37-38); hosted and cross-device behavior remain open. |
| 38 | Absolute and idle expiry | Partial | Disposable Auth enforces configured absolute and idle expiry on refresh, with in-window controls. [Evidence](session-expiry-qualification.md), including ordinary access expiry at the Identity API. Optional Identity API windows reject already-issued bearer access after expiry. Hosted policy alignment and installed acceptance remain open. |
| 39 | Secure HttpOnly SameSite cookies | Trace | Current source and tests still need tracing; absence not established. |
| 40 | HTTPS | Partial | [Flutter API](flutter-api-https.md) requires an explicit HTTPS origin in profile/release; local development HTTP remains debug-only. Hosted certificates, reverse proxy and signed-device acceptance remain open. |
| 41 | CSRF | Partial | Disposable API demonstrates exact browser origins and rejects cookie-only access. [Evidence](browser-origin-qualification.md); embedded and hosted flows remain open. |
| 42 | XSS | Partial | [Reference build](reference-web-script-policy.md) restricts script sources. Mounted rendered-content checks, embedder and hosted policy remain open. |
| 43 | Session fixation prevention | Partial | A new disposable login receives a distinct session; renewal stays bound to its original session. [Evidence](session-expiry-qualification.md#concurrent-session-policy-43-48); browser/native storage and hosted acceptance remain open. |
| 44 | Logout | Partial | Disposable Auth local sign-out revoked refresh only for the calling session. Hosted cross-device acceptance remains open. |
| 45 | Global logout | Partial | Session binding exercised; a separate prior provider session could no longer refresh after local password-recovery global sign-out. Hosted cross-device behavior remains open. |
| 46 | Device inventory and revocation | Partial | Actual Identity API, Auth, PostgREST, and PostgreSQL verified own inventory, scoped revocation, and an audit event. [Provider logout confirmation](provider-logout-confirmation.md) refuses redirects and ambiguous results; all three API scopes were verified in disposable Auth. Optional [private session metadata](api-session-inventory-qualification.md#optional-private-session-details) adds the provider refresh timestamp without exposing IP or user agent. Hosted and device acceptance remain open. |
| 47 | Trusted devices | Trace | Current source and tests still need tracing; absence not established. |
| 48 | Concurrent session caps | Partial | The opt-in provider policy denies older-session renewal. A separately configurable [Identity API cap](session-expiry-qualification.md#optional-identity-api-session-cap) also rejects older unexpired access without revoking provider sessions. Hosted policy and installed products remain open. |
| 49 | Mobile Keychain/Keystore | Partial | [Protected native storage](native-credential-storage.md) scopes Android Keystore and iOS Keychain session and PKCE records without plaintext fallback. [Native opt-out](native-session-preference.md) preserves that verifier protection and verifies old session removal. Platform-channel fixtures do not certify signed devices. |
| 50 | Multi-tab sync | Partial | [Mounted disposable Chromium](browser-session-preference.md#shared-tab-session-synchronization-id-050) verifies shared sign-in and sign-out without reload, with a different tab-private account unaffected. Hosted and installed browsers remain open. |
| 51 | Password rules | Partial | [New-password validation](password-storage-qualification.md#new-password-minimum-unicode-parity-12) uses a 12-code-point minimum and the same 72-byte maximum as disposable Auth. Hosted policies remain open. |
| 52 | Strength meter | Partial | Embedded password feedback tested; browser/device acceptance remains. |
| 53 | Show/hide password | Partial | Embedded password feedback tested; browser/device acceptance remains. |
| 54 | Password manager support | Partial | [Web credential hints and Flutter autofill grouping](password-manager-hints.md) distinguish the email identifier and current/new passwords. Installed password manager and signed-device acceptance remain open. |
| 55 | One-way password hashing | Partial | Disposable Supabase Auth stores bcrypt verifiers and validates matching passwords. [Evidence](password-storage-qualification.md); hosted configuration remains unverified. |
| 56 | Password salting | Partial | Equal synthetic passwords produce different salts in disposable Supabase Auth. [Evidence](password-storage-qualification.md); hosted configuration remains unverified. |
| 57 | Leaked password checks | Partial | [Provider policy rejection](api-signup-resend-qualification.md#provider-password-policy-refusal-at-public-registration-12-57) is safely translated without account or breach details. Synthetic rejection fixture only; configured external breach detection and outage policy are unverified. |
| 58 | Forgot password | Partial | Disposable Auth issued the recovery session on the exact HTTPS callback; Identity updated the same account and signed out globally. Hosted, browser event and signed-device acceptance remain open. |
| 59 | Expiring reset links | Partial | Disposable Auth denies the expired unused link and a previously consumed link, without a recovery credential. [Evidence](password-recovery-qualification.md#link-lifetime-and-use-once-boundary-18-59); hosted and signed-device expiry remain open. |
| 60 | Current-password change | Partial | Actual local Identity API denied an incorrect current password, then verified the change and prior-session revocation. Password proof is bounded and provider outage does not change the password. Confirmation fails closed; hosted and device acceptance remain open. |
| 61 | Password history | Trace | Current source and tests still need tracing; absence not established. |
| 62 | Optional enterprise password expiry | Trace | Current source and tests still need tracing; absence not established. |
| 63 | SMS MFA | Trace | Current source and tests still need tracing; absence not established. |
| 64 | Email MFA | Trace | Current source and tests still need tracing; absence not established. |
| 65 | TOTP | Partial | Primary and backup TOTP verified against disposable Auth. [Separate reference web code inputs](web-authenticator-code-inputs.md) have offline tests. Hosted, mounted browser and signed-device acceptance remain open. |
| 66 | Push approval | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 67 | Hardware security keys | Partial | [Disposable virtual USB key](usb-security-key-qualification.md) passed enrollment, verified sign-in and removal in the mounted web app. Physical keys and hosted or signed-device acceptance remain open. |
| 68 | Backup codes | Partial | Identity offers independently verified backup TOTP, not recovery codes. [Default and privilege tests](backup-totp-qualification.md#provider-code-capability-versus-identity-policy-68); hosted provider settings and all-factor loss remain open. |
| 69 | MFA enrollment/removal | Partial | Disposable Auth denied AAL1 add/remove and preserved the verified backup after AAL2 primary removal. Hosted and signed-device acceptance remain open. |
| 70 | Lost factor recovery | Partial | [Independent owner factor replacement](https://github.com/Anselm04/TrillionAI-Identity/pull/220) binds two signatures to the exact held session. Disposable PostgreSQL verified replacement, replay denial, session revocation and audit rollback. [Lifecycle evidence](owner-recovery-lifecycle.md). Authorized custodian enrollment, configured Auth and lost held-session incident handling remain open. The operator can [diagnose the hold without changing it](owner-recovery-lifecycle.md#read-only-diagnosis-of-an-existing-hold). |
| 71 | Step-up authentication | Partial | Disposable Auth verified the owner route. [Web and Flutter checks](api-owner-stepup-qualification.md) verify that stale client confirmations are discarded. Mounted, hosted and signed-device acceptance remain open. |
| 72 | Reauthentication | Partial | TOTP selection, removal contract, and fresh assurance exercised; verify configured enrollment and removal. |
| 73 | Rate limits | Partial | Shared quotas exercised; direct provider routes, production capacity and applicable lockout policy remain. |
| 74 | Account lockout | Partial | Shared quotas exercised; direct provider routes, production capacity and applicable lockout policy remain. |
| 75 | Brute-force protection | Partial | Shared quotas exercised; direct provider routes, production capacity and applicable lockout policy remain. |
| 76 | Credential stuffing protection | Partial | Shared quotas exercised; direct provider routes, production capacity and applicable lockout policy remain. |
| 77 | Suspicious login detection | Partial | [Default-off repeated password-denial signal](repeated-password-denial-signal.md) emits a fixed operator event without identifying an account or changing authorization; qualified with disposable Auth and the shared rate store. Hosted activation, alert routing and broader coverage remain open. |
| 78 | IP restrictions | Partial | [Default-off privileged network rules](privileged-network-policy.md) apply in addition to role and MFA. Exact-family, HTTP fixture, and disposable Auth/PostgREST/PostgreSQL checks passed. Actual hosted proxy topology and activation remain open. |
| 79 | Bot detection | Trace | Current source and tests still need tracing; absence not established. |
| 80 | Breach monitoring | Trace | Current source and tests still need tracing; absence not established. |
| 81 | Security headers | Partial | [Offline API](browser-origin-qualification.md) asserts Helmet and no-store; the [reference build](reference-web-script-policy.md) emits a document policy and a portable HTTP header policy tested over loopback. Configured host/CDN enforcement and installed-product policies remain open. |
| 82 | Injection protection | Trace | Current source and tests still need tracing; absence not established. |
| 83 | One-time code/link security | Partial | PKCE, consent, OAuth provisioning and SAML initiation tested. [Disposable OAuth](managed-oauth-local-qualification.md#disposable-oauth-consent-and-pkce-32-83) denies without exchange, approves with one exchange, and consumes the SDK transaction. Hosted callbacks and applicable federation remain open. |
| 84 | Secret management and rotation | Partial | Disposable service-key issue, cutover and revocation verified. [Evidence](service-credential-qualification.md); production vault, provider secrets and signing-key rollover unverified. |
| 85 | Security alerts by email | Partial | [Disposable provider notices](security-notifications.md) cover verified TOTP enrollment/removal, the guarded password-change route and customer-completed password recovery, with or without owner assistance. Hosted delivery, direct administrator mutation notices and other alerts remain open. |
| 86 | Login history | Partial | [Recent Identity API password sign-ins](recorded-password-sign-ins.md), scoped to the current account and tested in disposable PostgreSQL and Auth. Direct provider methods, installed clients and hosted product history are not yet qualified. |
| 87 | Audit logs | Partial | Transactional audit, concurrent capture, provider matching and backend audit outages tested offline. The disposable recovery fixture independently proves reset completion and checks the same account’s committed request and password-update events separately. Witness preparation and signed archive restore tested; configured-provider evidence, external outcomes and actual witness/retention operation remain. |
| 88 | SPF DKIM DMARC | Trace | Current source and tests still need tracing; absence not established. |
| 89 | Email templates | Partial | Disposable Auth rendered tracked signup, recovery, email-change and numeric-code templates. [Evidence](email-template-qualification.md); hosted delivery and installed templates remain unverified. |
| 90 | Optional SMS provider | Partial | Phone flow fixtures; approved configured-provider delivery still not exercised. |
| 91 | Profile editing | Partial | Identity web and Flutter load and save the authenticated profile with offline coverage. Hosted and signed product checks remain separate. |
| 92 | Change email with confirmation | Partial | Both confirmation orders passed against disposable Supabase Auth, Mailpit, and the web SDK over loopback HTTPS. Hosted SMTP, full browser callback, and signed-device acceptance remain open. |
| 93 | Change phone with verification | Partial | SDK confirmation requires the intended account and number; offline pending and replay tests. Configured SMS delivery and device acceptance remain open. |
| 94 | Change username | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 95 | Recovery contacts | Trace | Current source and tests still need tracing; absence not established. |
| 96 | Connected accounts | Partial | Web and Flutter display provider-reported connected methods for the verified active session, without metadata or mutations. Hosted Google/Apple and signed-device acceptance remain open. |
| 97 | Communication preferences | Partial | [Optional account email preference](communication-preferences.md) defaults off and is account-scoped, audited and exportable. Security and verification mail are not configurable here. Hosted and signed-device acceptance remain open. |
| 98 | Deactivate account | Partial | [Owner-operated reversible suspension](owner-customer-suspension.md) is default-off, audited and revokes subject sessions. Customer self-service and hosted activation remain open. |
| 99 | Reactivate account | Partial | [Exact owner restoration](owner-customer-suspension.md) preserves unrelated provider bans. Disposable Auth verified old credentials stay revoked and fresh sign-in returns the same customer. Self-service and installed acceptance remain open. |
| 100 | Permanent deletion | Partial | [Disposable Identity API](api-account-deletion-qualification.md) verifies ownership and erasure holds, and hard deletion only for the eligible synthetic account. An unavailable required audit prevents cancellation and deletion before either begins. Unconfirmed password proof or session revocation stops before billing, product cleanup or deletion. Authoritative product cleanup, retention and billing remain open. |
| 101 | Support-assisted recovery | Partial | Disposable owner-assisted customer recovery verified; authorization and provider delivery waits are bounded. [Evidence](password-recovery-qualification.md#owner-assisted-customer-email-101-106). Owner all-factor replacement is implemented and qualified at the disposable database boundary under ID-070; real custodian enrollment, configured Auth and incident handling remain open. |
| 102 | Account states | Partial | Disposable auth verified active, provider-suspended and freshly restored account behavior. [Evidence](account-state-qualification.md); hosted and other states remain open. |
| 103 | User search | Partial | [Exact owner-only lookup and opt-in web console](owner-customer-lookup.md) return one UUID under fresh MFA and transactional audit. Synthetic HTTP, mounted web and disposable Supabase Auth/API/PostgreSQL tests passed. Installed operator acceptance remains open. |
| 104 | Suspend/ban | Partial | Disposable provider suspension denies sign-in, protected access and renewal for the selected account. [Evidence](account-state-qualification.md); [Owner workflow](owner-customer-suspension.md) is qualified in disposable Auth; [Optional owner console](owner-customer-suspension-web.md) passes mounted browser tests; hosted activation remains open. |
| 105 | Admin deletion | Trace | Current source and tests still need tracing; absence not established. |
| 106 | Force reset/logout | Partial | Disposable Identity API verifies fresh owner MFA, scoped customer force-logout with an audit record, and unaffected accounts. [Evidence](api-owner-stepup-qualification.md#owner-initiated-customer-session-revocation-106). Disposable [assisted email](password-recovery-qualification.md#owner-assisted-customer-email-101-106) also passed; hosted and signed-device acceptance remain open. |
| 107 | Audited constrained support impersonation | Partial | [Opt-in customer-consented support view](customer-consented-support-view.md) shows only two read-only checks to a freshly verified owner. Disposable expiry, revocation, session, audit, and privilege checks passed. No customer credentials or role switching. Optional reference web controls passed mounted checks; native and installed acceptance remain open. |
| 108 | Bulk migration | Trace | Current source and tests still need tracing; absence not established. |
| 109 | Soft/hard deletion | Trace | Current source and tests still need tracing; absence not established. |
| 110 | Account linking | Partial | Embedded web and Flutter initiation and callback confirmation, plus guarded unlinking, are covered by [offline fixtures](connected-accounts.md). Configured-provider MFA, real callback ownership/collision behavior and installed product activation remain unverified. |
| 111 | Safe unlinking | Partial | [Disposable provider and Identity API](connected-accounts.md#disposable-provider-qualification-id-111) preserved the original email sign-in, scoped removal and revocation, denied unsafe selections and missing proof, and recorded provider and Identity audit. Removal stops if password proof is unavailable or the temporary sign-out is unconfirmed. Hosted manual linking, real provider callbacks and concurrent changes remain unverified. |
| 112 | Organisations and teams | Partial | Real disposable Identity API covers organisation creation, owner/staff rosters, last-owner protection and removal. [Evidence](api-tenant-qualification.md); product tenancy remains open. |
| 113 | Team invites | Partial | Real disposable API covers scoped listing, verified recipient acceptance once, pending revocation and corresponding audit events. [Evidence](api-tenant-qualification.md); product invite acceptance remains open. |
| 114 | Domain joining | Partial | [Default-off verified-domain request intake](organisation-domain-join-intake.md) passed against disposable Auth and PostgreSQL without granting membership. Private owner review requires fresh MFA and the existing invitation must still be accepted separately. Opt-in [web](organisation-domain-join-intake.md#reference-web-controls) and [Flutter](organisation-domain-join-flutter.md) controls are covered by local UI fixtures. Hosted operator verification and signed-device/installed acceptance remain open. |
| 115 | SCIM provisioning | Scope hold | Earlier owner direction deferred this capability; do not implement unless approved scope changes. |
| 116 | Tenant isolation | Partial | Real disposable API checks isolated organisation discovery and denies unrelated detail, roster and invite reads; removal ends access. [Evidence](api-tenant-qualification.md); product tenancy remains open. |
| 117 | Account switching | Partial | [Native account presentation boundary](native-account-transition.md) clears prior-account state on replacement and keeps recovery bound to its session. Browser shared/tab isolation has mounted fixtures; installed account-switch journeys remain open. |
| 118 | Consent records | Partial | [Policy receipt storage](versioned-policy-receipts.md): Same-account receipts and atomic audit tested in disposable SQL; actual API and provider verified account-private status and export. Installed-product acceptance remains open. |
| 119 | Terms reacceptance | Partial | [Policy receipt storage](versioned-policy-receipts.md): A new version does not inherit acceptance or appear accepted in status. [Optional web review](policy-receipts-web-review.md) requires fresh review of the current version; host publication and enforcement remain open. |
| 120 | Nonessential cookie consent | Partial | [Mounted standalone flows](reference-browser-privacy.md) passed without cookies or external tracking requests. The reference uses scoped auth storage. Host analytics, applicable consent and installed-product acceptance remain separate. |
| 121 | Data export | Partial | Actual local Identity API exported the caller’s profile and all 205 own memberships across pages, excluding unrelated data. [Policy history](versioned-policy-receipts.md#private-receipt-history-in-account-exports) stays scoped to the caller. The download states its Identity scope and does not claim product-wide completeness. Product-owned and hosted export remain open. |
| 122 | Erasure | Partial | Signed receipt and inventory fixtures plus the [disposable API erasure hold](api-account-deletion-qualification.md) passed. An independently controlled database operator records verified mapping and erasure evidence; the application service can check holds but cannot register or release them. Authoritative product cleanup, retention and billing remain open. |
| 123 | Retention | Partial | [Expired signup preapproval cleanup](signup-admission-retention.md) is operator-only and verified in disposable PostgreSQL; the separate waitlist expiry purge remains bounded and private. [Eligible synthetic account deletion](api-account-deletion-qualification.md) and [domain request lifecycle](organisation-domain-join-intake.md#expiry-and-operator-cleanup) have disposable evidence. Approved retention operation and authoritative product cleanup, retention and billing remain open. |
| 124 | Child protection | Trace | Current source and tests still need tracing; absence not established. |
| 125 | Accessibility | Partial | [Reference keyboard focus](web-keyboard-focus.md) passes built-style contrast and mounted sign-in, recovery, signup and two-step challenge navigation. Mounted Chromium verified sign-in feedback updates an existing live region. Reference Flutter provides a stable live region. Device screen reader, touch and product acceptance remain open. |
| 126 | User database | Partial | [Disposable PostgreSQL restore](user-database-restore-qualification.md) preserved account, profile and owner links and role boundaries. Fresh local Auth verified sign-in to the original restored account. Hosted restore remains open. |
| 127 | Redirect allowlist | Partial | PKCE, consent, OAuth provisioning and SAML initiation tested. [Disposable OAuth](managed-oauth-local-qualification.md#disposable-oauth-consent-and-pkce-32-83) denies without exchange, approves with one exchange, and consumes the SDK transaction. Hosted callbacks and applicable federation remain open. |
| 128 | Environment separation | Partial | Backend startup validates HTTPS, distinct public/privileged keys, CORS origins and production shared limits. [Web](reference-web-public-key-boundary.md) and [Flutter](reference-flutter-public-key-boundary.md) guard against recognized privileged Supabase keys. Hosted project separation and secret provenance remain open. |
| 129 | Errors/loading | Partial | [Web](authenticated-web-request-deadline.md) and [Flutter](authenticated-flutter-request-deadline.md) authenticated requests have bounded network deadlines without automatically retrying uncertain writes. [Public email-code requests](passwordless-email-timeout.md) distinguish uncertain delivery and allow verification without automatic resend. [Server-side email-code provider requests](passwordless-provider-deadline.md) and [HTTP and reference web and Flutter password sign-in](password-provider-deadline.md) also have bounded provider waits. [Refresh rotation transport and verification](refresh-postcheck-deadline.md) are time-bounded, distinguish throttling and outages from confirmed expiry or revocation, and return no uncertain tokens. [Public recovery requests](recovery-request-boundary.md) also preserve recipient privacy and bound the provider wait. [Protected requests](protected-request-deadlines.md) also bound provider verification, session and role reads; a disposable session recovered unchanged after interruptions to each dependency. [HTTP registration and resend](registration-mail-deadlines.md) now cancel stalled provider calls without duplicate requests. Installed and configured-provider failure coverage remains open. |
| 130 | Flow regression tests | Partial | Native association fixtures passed. [TestLab web](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47206797987) built with the exact Identity candidate enabled, with 17 tests passing; [disposable server authorization](testlab-identity-boundary.md) passed separately. Signed devices and hosted callbacks remain open. |
| 131 | Monitoring/alerts | Partial | Disposable readiness checks Auth plus the role store and recovers after either interruption. [Evidence](readiness-qualification.md); configured monitoring and alert delivery remain open. |
| 132 | Provider selection | Trace | Current source and tests still need tracing; absence not established. |
| 133 | Authorization and permissions | Partial | Tenant and invitation fixtures remain. Actual local owner route denied AAL1 and non-owners even with MFA. Hosted and product tenancy acceptance remain open. |
| 134 | API keys and service accounts | Partial | Disposable confidential-client keys and tenant isolation verified. [Evidence](service-credential-qualification.md); consumer and configured entitlement coverage remains. |
| 135 | Subscription entitlements | Partial | Scoped credentials and billing contracts tested; configured entitlement coverage remains. |
