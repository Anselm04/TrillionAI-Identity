# Registration and verification resend provider deadlines (IDs 1, 5, 129)

The Identity HTTP signup and resend routes use the existing eight-second
Supabase request deadline. They do not follow redirects or retry an
uncertain provider request. A stalled operation gets its generic service
unavailable response. The default neutral outcomes, verified callback,
provider password rules, and handling of an optional CAPTCHA proof are
unchanged. A client should not assume a timed-out provider attempt
sent nothing. Direct browser and native SDKs are not changed here.

Reference-first: inspected Supabase Auth revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76` request deadlines in
`internal/api/middleware.go` (blob
`ee9590ea32b7cadc9f93179f346736f43a90e388`) and the pinned Auth JS
2.71.1 `signUp` and `resend` use of the configured fetch transport.
No upstream source was copied.

The synthetic HTTP test stalls both provider routes in parallel. It
verifies both abort signals, exactly one call per route, refusal to
follow redirects, and the existing generic availability responses.
No mail is actually sent as part of this failure fixture.
