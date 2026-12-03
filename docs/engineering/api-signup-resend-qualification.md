# Registration, verification resend and duplicate handling (1, 16, 17, 21)

Baseline `1735923245cb112694584f3132d4ff9e24ac414a`.
Inspected pinned Supabase Auth MIT
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, signup
`internal/api/signup.go` (`7399723da1b9dc64397089d81a1bcb3d6bb7a12c`),
resend `internal/api/resend.go` (`22bac98ece6a6bf916b7bdda08b21479796ea20c`),
and mail cooldown `internal/api/mail.go`
(`c29f62e18c4123e5860cf063dfe30149b21c2987`).
Commercial and license references are in AGENTS.md. No provider code copied.

Identity now keeps the verification resend response neutral when the
provider applies an address-specific mail cooldown. The provider still
enforces that cooldown. Identity's independent request limits and genuine
provider failures still retain their existing responses. A neutral response
acknowledges the request, not delivery.

With the [pinned disposable stack](api-session-inventory-qualification.md)
and a compiled backend, run
`bash scripts/qualify-email-change-loopback.sh --include-api-signup-resend`.
The actual API and Auth reject login while the synthetic account is
unverified, protect the resend cooldown without delivering an extra email,
send a fresh link only to its pending verified destination once eligible,
and then accept sign-in with the original credential. A duplicate signup
for the confirmed account returns neutral acceptance without replacing
its credential or principal. Hosted mail, rendered browser flow and
signed-device acceptance are not claimed.
