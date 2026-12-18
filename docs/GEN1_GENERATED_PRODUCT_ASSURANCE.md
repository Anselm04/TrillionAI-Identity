# Generation 1.0 — generated product assurance and independent product boundaries

Owner-directed 2026-12-14. LOCKED acceptance requirements, not implementation or legal certification. Reconcile with existing authoritative source and SSA-01–102 before engineering; preserve existing features, order and product independence. Apply to Generation 1.0 only. No new subsystem, mandatory subscription, production deployment, expenditure or repository consolidation authorized. Do not expose confidential design, customer data or operational details. Applicable legal requirements require current official-source review and qualified specialist input where necessary. Record evidence per exact revision, policy, target environment and applicable requirement. Never infer compliance from a template or successful compile. Continue ordinary engineering; block only unsupported claims and unauthorized or unsafe release actions.

## Local requirements

- AF-SA-16 — Provide independently qualified reusable authentication/authorization contracts for applicable generated applications, scoped credentials and recovery; do not embed Identity as a mandatory service or require auth on legitimately public routes; verify tenant isolation and revocation.

## Related acceptance registers

- SSA-01–102 in the existing responsible repositories; AF-SA items refine particularly SSA-14, 19–26, 31–37, 42–48, 55–64, 66–77, 85–90, 100–102.
- AppForge source authority: `docs/SOURCE_OF_TRUTH.md` in the actual repository `Anselm04/AppForge.` (trailing period).
- Cross-product qualification: https://github.com/Anselm04/TrillionAI-TestLab/blob/main/docs/TECHNOLOGY_INTELLIGENCE_QUALIFICATION.md

## Generation 1.0 engineering review reopened

The owner lifted the Generation 1.0 engineering freeze. Review the existing acceptance scope against current source and tests, including features merged after the original checkpoint. Use verified findings to decide which engineering work to undertake. The [reopened engineering investigation](engineering/gen1-reopened-investigation.md) records the current findings. The TestLab qualification handover records the separate release evidence requirements.

The previous checkpoint was the passwordless registration merge [#460](https://github.com/Anselm04/TrillionAI-Identity/pull/460), `3ba2ca10abb95aecb7b3164b58cb3a642f089fcf`. [Main CI run 49905919145](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49905919145) passed the backend, web, OAuth SDK, Flutter and PostgreSQL recovery jobs on that revision. The earlier `5486afbb6a4fe7d6020c20ac84d8172e733c2017` reconciliation, the 135-ID register and the focused reviews remain evidence for their reviewed revisions.

Prior source reconciliation:

- AF-SA-16 is the existing embeddable web, TypeScript, and Flutter clients (`web/src/IdentityAuth.tsx`, `web/src/identity-auth-client.ts`, `flutter/lib/trillionai_identity.dart`) plus server session, tenant, and revocation checks. Public routes are not forced through authentication. No second identity provider was added.
- SSA-34, SSA-35, SSA-36, SSA-37, and SSA-95 are covered by existing session, service-credential, TOTP, owner-recovery, tenant, audit, customer-deletion, and passkey modules. SSA-69 delegation chains and SSA-70 post-quantum migration are not present and are not added: service credentials already refuse any scope other than `identity:service:read`, and signing verifiers accept only Ed25519.
- SSA-71 and SSA-96 are covered where they refine existing consent, eligibility, export, deletion, and fail-closed provider checks. A live statutory-notice program and a hosted offline identity mode are not invented here.
- ID-033 SAML initiation exists. LDAP remains external. ID-061 has current-password denial and enterprise expiry, not a parallel password-history store. ID-064 email OTP stays first-factor only. ID-080 signed intake exists and defaults to evidence-only. ID-105 local preparation exists; `finalizeUnderFence` has no installed adapter. ID-124 eligibility evidence and `identity_product_eligibility_allowed` exist and are not seeded as a legal policy.
- The earlier reconciliation included #457, `f9eca98686faade5863647035797caddfa8d3da8`. Passwordless registration was subsequently added in #460.
- Identity offline validation on `5486afbb6a4fe7d6020c20ac84d8172e733c2017` succeeded: [run 49268191777](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49268191777). Jobs `backend`, `web`, `oauth-sdk`, `flutter`, and `postgres-recovery` all completed successfully. The source freeze is merge [#458](https://github.com/Anselm04/TrillionAI-Identity/pull/458) at `8fc97a8c0a442d13dc30190bd63010b96243f6eb`, with main CI [run 49503549523](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/49503549523) also successful for those five jobs.

### Outside source engineering

Independent mathematical verification, multi-tenant capacity qualification, and production qualification are TestLab work. Handover: `docs/GEN1_TESTLAB_QUALIFICATION_HANDOVER.md`. No paid infrastructure and no production deployment.
