# Deadline for authenticated web requests (ID 129)

The embedded web console gives one authenticated network request a
30-second deadline covering both response headers and its JSON body.
A stalled or incomplete response never turns into success. Existing
session binding, HTTPS checks, no-store requests and redirect policy
are unchanged. The SDK's own session handling is not part of this
network deadline.

The client does not automatically retry. A timeout during a write does
not prove that the server rolled back or never received it. The message
asks the operator to check the current state before retrying. Read-only
requests report the timeout without asserting an account-state change.

Reference-first: public AbortSignal behavior and the pinned Node
`v22.23.5` implementation in `lib/internal/abort_controller.js` (blob
`c312c163af4fc98a991b6d8eb1a8d9a74390636a`); GitHub Actions uses the
repository-pinned commercial Node runner. Identity uses the existing
platform primitive, with no dependency or upstream source copying.
`web/test/api-deadline.test.mjs` drives a disposable HTTP server for
stalled headers, incomplete response bodies, single-attempt writes and
successful response parsing. This does not qualify native transports or
every hosted provider failure.
