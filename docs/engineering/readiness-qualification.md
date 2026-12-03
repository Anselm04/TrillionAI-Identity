# Identity dependency readiness

`GET /health` is process liveness and does not call external dependencies.
`GET /ready` checks both the Auth HTTP listener using the publishable key and
the role-store read through PostgREST using the existing backend credential.
Before this change, the second path alone could keep Identity reporting ready
while the Auth listener could not respond. Readiness now returns only a bounded,
noncacheable ready/not-ready result. Redirects from the Auth probe are not
followed, and the existing single-flight deadline remains shared across probes.

[Supabase documents the Auth health endpoint and publishable-key header](https://supabase.com/kb/troubleshooting/how-do-i-check-gotrueapi-version-of-a-supabase-project-lQAnOR).
The pinned Auth reference `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT,
commercial reference in [AGENTS.md](../../AGENTS.md)) registers and implements
the handler in `internal/api/api.go` (`2c3541526509817525723ffb6a90f37f05d3ba5c`).
The upstream HTTP health check is deliberately not presented as a full
authentication transaction or a database-integrity check. No upstream code was
copied.

With the reviewed disposable toolchain used by the other local API runs, build
the backend and run `bash scripts/qualify-email-change-loopback.sh --qualify-api-readiness`.
The compiled API reaches real loopback Auth and PostgREST in the healthy case;
the test interrupts each dependency separately at the local proxy, confirms
not-ready and continued liveness, then resumes readiness without a restart.
Hosted monitor configuration, alert routing and delivery remain unqualified.
