# Identity dependency readiness

`GET /health` is process liveness and does not call external dependencies.
`GET /ready` checks both the Auth HTTP listener using the publishable key and
the role-store read through PostgREST using the existing backend credential.
Before this change, the second path alone could keep Identity reporting ready
while the Auth listener could not respond. Readiness now returns only a bounded,
noncacheable ready/not-ready result. Redirects from the Auth probe are not
followed, and the existing single-flight deadline remains shared across probes.
The Auth response must be final HTTP 200 JSON with the pinned GoTrue service
name and a string version (the pinned source build can leave it blank). The stream is capped at 4 KiB and unread data is
cancelled, so a proxy placeholder, empty or partial success, or unbounded
response cannot count as healthy. The version is not logged or returned.
A managed provider or proxy must preserve that health response contract.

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

## Optional private readiness transition events

With `IDENTITY_READINESS_EVENTS` enabled, process-local logs receive a
fixed readiness event after two matching dependency probes confirm a
transition. An initially healthy instance stays quiet. Concurrent
requests sharing one probe count once; a timed-out probe is not followed
by a separate queued probe while its dependencies are still settling.
Logger failures cannot change the HTTP result. No endpoint, account
identifier, request metadata or provider error is written to these events.

The actual disposable API fixture exercises repeated failure, stable
recovery and independent liveness. It also verifies that the public
response remains the same minimal status. This is not a hosted log
collector, scheduled probe, alert destination, deployment, or delivery
test. Configured monitoring remains separate.
