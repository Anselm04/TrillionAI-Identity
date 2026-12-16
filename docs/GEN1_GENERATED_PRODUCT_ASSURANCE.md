# Generation 1.0 — generated product assurance and independent product boundaries

Owner-directed 2026-12-14. LOCKED acceptance requirements, not implementation or legal certification. Reconcile with existing authoritative source and SSA-01–102 before engineering; preserve existing features, order and product independence. Apply to Generation 1.0 only. No new subsystem, mandatory subscription, production deployment, expenditure or repository consolidation authorized. Do not expose confidential design, customer data or operational details. Applicable legal requirements require current official-source review and qualified specialist input where necessary. Record evidence per exact revision, policy, target environment and applicable requirement. Never infer compliance from a template or successful compile. Continue ordinary engineering; block only unsupported claims and unauthorized or unsafe release actions.

## Local requirements

- AF-SA-16 — Provide independently qualified reusable authentication/authorization contracts for applicable generated applications, scoped credentials and recovery; do not embed Identity as a mandatory service or require auth on legitimately public routes; verify tenant isolation and revocation.

## Related acceptance registers

- SSA-01–102 in the existing responsible repositories; AF-SA items refine particularly SSA-14, 19–26, 31–37, 42–48, 55–64, 66–77, 85–90, 100–102.
- AppForge source authority: `docs/SOURCE_OF_TRUTH.md` in the actual repository `Anselm04/AppForge.` (trailing period).
- Cross-product qualification: https://github.com/Anselm04/TrillionAI-TestLab/blob/main/docs/TECHNOLOGY_INTELLIGENCE_QUALIFICATION.md

## Engineering freeze — Generation 1.0 source scope

Restored on 17 December 2026 after owner-directed passwordless email registration. The current freeze pin is merge [#460](https://github.com/Anselm04/TrillionAI-Identity/pull/460), `3ba2ca10abb95aecb7b3164b58cb3a642f089fcf`. Main CI [run 49905919145](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49905919145) succeeded for `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery`. This freezes further Generation 1.0 feature engineering. It is not legal certification, mathematical verification, multi-tenant capacity qualification, or production acceptance. Identity stays a reusable authentication component. It is not integrated into AppForge. The security repository name is TrillionOS-Security.

Passwordless registration uses the existing Supabase Auth provider. It does not add a second identity store. Password signup, existing-account sign-in, admission limits, CAPTCHA forwarding, and owner MFA remain. Live mail delivery, delivery latency, and large-scale concurrent registration stay `NOT_EXECUTED`. This restoration adds no runtime behavior.

The earlier pin remains historical: frozen after scoped source reconciliation of `5486afbb6a4fe7d6020c20ac84d8172e733c2017`.

No runtime behavior is added by this freeze. The 135-ID register, focused reviews, and `docs/engineering/current-requirements.json` stay historical evidence pinned to their reviewed revisions. They are not rewritten. `docs/engineering/focused-reviews/ID-105.json` still says `confirmed missing`; that statement is superseded for local authorization, finality, freeze, and reservation by merged pull requests #448 and #450–#456. Do not reimplement those paths.

Reconciled against source, not reopened:

- AF-SA-16 is the existing embeddable web, TypeScript, and Flutter clients (`web/src/IdentityAuth.tsx`, `web/src/identity-auth-client.ts`, `flutter/lib/trillionai_identity.dart`) plus server session, tenant, and revocation checks. Public routes are not forced through authentication. No second identity provider was added.
- SSA-34, SSA-35, SSA-36, SSA-37, and SSA-95 are covered by existing session, service-credential, TOTP, owner-recovery, tenant, audit, customer-deletion, and passkey modules. SSA-69 delegation chains and SSA-70 post-quantum migration are not present and are not added: service credentials already refuse any scope other than `identity:service:read`, and signing verifiers accept only Ed25519.
- SSA-71 and SSA-96 are covered where they refine existing consent, eligibility, export, deletion, and fail-closed provider checks. A live statutory-notice program and a hosted offline identity mode are not invented here.
- ID-033 SAML initiation exists. LDAP remains external. ID-061 has current-password denial and enterprise expiry, not a parallel password-history store. ID-064 email OTP stays first-factor only. ID-080 signed intake exists and defaults to evidence-only. ID-105 local preparation exists; `finalizeUnderFence` has no installed adapter. ID-124 eligibility evidence and `identity_product_eligibility_allowed` exist and are not seeded as a legal policy.
- Last functional source change is #457, `f9eca98686faade5863647035797caddfa8d3da8`. Later commits through `5486afbb6a4fe7d6020c20ac84d8172e733c2017` are acceptance text only.
- Identity offline validation on `5486afbb6a4fe7d6020c20ac84d8172e733c2017` succeeded: [run 49268191777](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49268191777). Jobs `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery` all completed successfully. The source freeze is merge [#458](https://github.com/Anselm04/TrillionAI-Identity/pull/458) at `8fc97a8c0a442d13dc30190bd63010b96243f6eb`, with main CI [run 49503549523](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49503549523) also successful for those five jobs.

### Outside source engineering

Independent mathematical verification, multi-tenant capacity qualification, and production qualification are TestLab work. Handover: `docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md`. No paid infrastructure and no production deployment.
