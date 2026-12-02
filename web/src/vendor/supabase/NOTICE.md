Source: Supabase upstream project (https://github.com/supabase/supabase), retrieved from Anselm04/Supabase-Source-Code-Reference, tree ef2d9254ebdc7946a9148aecca93e6fec0a09b61, path apps/ui-library/registry/default/blocks/safe-next-path/lib/safe-next-path.ts, blob f727da65643b969deb7cac96c86c5c0fe12e2aa4. Imported unchanged. Repository-level Apache-2.0 license preserved alongside source. Supabase trademarks remain their owners' property.

SignUpForm: Supabase reference blob e5dd69083bae55a60fbfb7230f492c68fd2e8709, retrieved from Anselm04/Supabase-Source-Code-Reference. Modified for native markup, validation, email callback, shared client and session handling. Apache-2.0; see adjacent LICENSE.

LoginForm: Supabase reference blob 6e0a47a10793ebbee574ac28136e30580da63981. UpdatePasswordForm: blob 2f8624d83768187d3220886373b8b3e7b7a621dd. Both retrieved from Anselm04/Supabase-Source-Code-Reference, Apache-2.0. Modified for shared client, native markup, authorization-gated navigation, password confirmation and global sign-out retry.

RecoveryEmailForm: Supabase ForgotPasswordForm from the same reference revision, `apps/ui-library/registry/default/blocks/password-based-auth-react/components/forgot-password-form.tsx`, blob `dc3bddae1ca375059f9bd64bf3a936b98f308008`. Adapted for an injected client, host callbacks, native markup, and verification resend. Apache-2.0; see adjacent LICENSE.

The headless email callback method follows the Supabase React Router confirmation loader from the same owner reference revision, `apps/ui-library/registry/default/blocks/password-based-auth-react-router/app/routes/auth.confirm.tsx`, blob `2e24cd6e6d519129facc4391c5ee3099c431679d`. Identity retains the provider SDK call and leaves navigation to the host. Apache-2.0.

Web authenticator removal adapts `mfaUnenroll` from `apps/studio/data/profile/mfa-unenroll-mutation.ts`, blob `81378edc69e01e813b5261d256259ff0014bc098`, in the same owner reference tree (Apache-2.0). The injected provider client preserves the request and error behavior. Identity refreshes the account and assurance through its existing application state instead of Studio's React Query cache.

Phone verification delegates to Supabase's signed-in phone change flow in
`apps/docs/content/guides/auth/phone-login.mdx`, owner reference blob
`13ea1250d93f3c0a9d65a2ca783fe9f9ccb96162` (Apache-2.0). Identity uses the
injected provider client for the update and `phone_change` OTP verification.

Phone-only signup, password sign-in and SMS sign-in adapt the Supabase owner
reference `apps/docs/content/guides/auth/passwords.mdx` (blob
`e30d48bbdb0b42a7399d051b8c351fc56d3c5c7d`) and `phone-login.mdx`
(blob `13ea1250d93f3c0a9d65a2ca783fe9f9ccb96162`), Apache-2.0. The embedded
client delegates passwords and SMS code handling to its pinned Supabase SDK.

Web password strength feedback adapts the lazy-loaded zxcvbn pattern from
`apps/studio/lib/password-strength.ts` (blob
`6101ebfa70d91d321c4b8f26d092e4bcaab07a86`) and the accessible feedback from
`apps/studio/components/ui/PasswordStrengthBar.tsx` (blob
`3d43d09ed75e12d15c2233bc9f72d975bcd8d59a`) in the same Apache-2.0 reference
tree. Identity uses original markup and the separately distributed MIT
zxcvbn package. Feedback is advisory and calculated locally.
