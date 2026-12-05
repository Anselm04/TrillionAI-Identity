# Bounded lost-authenticator intake

An authenticated person's lost-authenticator report now waits at most four
seconds for its existing database operation. A missing or late confirmation
returns unavailable. Identity does not automatically resubmit an uncertain
write. The original guard, audit semantics and lack of reset/unlock authority
are unchanged.

Reference: pinned MIT Supabase Auth de07a71a7245e11076c5cc385afd6cd55b71ef76,
`internal/api/recover.go` (blob 7c967aaf009624b5479080292904650c3789806c)
carries its request context into the recovery data layer. Here the context
is an explicit Identity-to-PostgREST deadline for lost-factor intake, not
Supabase's password-recovery email. Commercial evidence is in AGENTS.md.
No provider code copied.
