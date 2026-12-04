# Reference web authenticator code inputs (65, 69, 71, 125)

The reference web page used one controlled text value for three
different authenticator forms: sign-in, enrollment and owner step-up.
When enrollment and owner verification were visible together, typing
into either field populated the other one. The provider and server
still verified the factor and session; this was an input-state problem,
not evidence that authorization could be bypassed.

Each form now owns its own native input. Its submit handler reads only
the submitted form, preserves the string including leading zeroes,
and clears that form after a successful provider verification. Form
identity also includes the session/account and factor so switching the
selected authenticator does not retain the old entry. The phone/browser
numeric keyboard and one-time-code hints do not change provider
validation. Sign-in, enrollment and owner step-up retain their original
factor choices, provider calls and required server checks.

Reviewed the separate enrollment and verification input state in
[Supabase's TOTP guide source](https://github.com/supabase/supabase/blob/7d0ac7c2f63bbf9612d4deb8b437b2e50a50eaeb/apps/docs/content/guides/auth/auth-mfa/totp.mdx)
at commit `7d0ac7c2f63bbf9612d4deb8b437b2e50a50eaeb`, source blob
`10c523a18d777cff91d0b3a5e39987f43c363b9c`, Apache-2.0 license blob
`49ea124025275674563eeff03af0f653ca49fdc0`.
[Supabase's customer evidence](https://supabase.com/customers/shotgun)
records an actual managed-platform customer bill. No upstream code
was copied or additional service introduced.

The committed tests verify isolated FormData, leading zeroes, missing
or ambiguous fields, and the actual page's three form bindings. The
binding test fails against the old shared-controlled-input page. This
does not replace a mounted-browser, device-keyboard or hosted MFA
acceptance check.
