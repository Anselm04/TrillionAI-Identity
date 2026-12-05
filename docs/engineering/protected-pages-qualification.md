# Mounted protected account pages (ID-030)

The reference web account view is guarded by the existing Supabase session,
a concurrent Identity `/me` check, and provider MFA assurance. No guard,
MFA check, or user interface behavior was changed for this qualification.

Run the existing loopback fixture:

```sh
bash scripts/qualify-email-change-loopback.sh --include-mounted-magic-link
```

The fixture mounts the actual Identity app on loopback HTTPS with disposable
Supabase Auth and an Identity API. The same synthetic account registers,
verifies, uses its ordinary setup screens, and enrolls a synthetic
authenticator. In a new password-only session the already-open peer tab and
primary both display the MFA prompt without showing protected session controls.
After the provider verifies the current authenticator code, the matching
account controls appear. Signing out removes them from both tabs. An injected
unavailable `/me` response elsewhere in the same fixture also confirms that a
provider session alone does not display the verified-account view.

This reuses the project’s reviewed provider MFA and session boundaries in
[owner step-up qualification](api-owner-stepup-qualification.md), together with
the [existing mounted email-link setup](email-sign-in-link-qualification.md).
The loopback fixture uses pinned Chromium and Playwright. Synthetic accounts,
authenticator data and mail stay in the disposable fixture; only sanitized
pass/fail is reported. Hosted products, signed Android/iOS behavior, owner
operating procedures, and outside qualification remain separate.
