# Browser request origin qualification

Identity's Bearer API permits CORS for its configured browser origins, without
credentialed CORS. An origin is not an identity credential: a configured browser
origin or a native caller without an Origin still needs the same authenticated
session on protected routes, and a cookie alone is not accepted.

Previously a browser origin rejected by the CORS middleware appeared as a 500
internal error. Identity now denies it with 403 and no CORS permission. The
global no-store directive also reaches preflights and early denials. The origin
list and authentication requirements are unchanged.

The executable offline HTTP test verifies exact configured origins, authorization
preflight, no credentialed CORS, 403 for unconfigured and opaque origins, and
401 on the protected route without a bearer. This is API middleware evidence;
the embedded/hosted browser session, product origins and any other transport
or cookie-based flow require their own acceptance.

Reference: Supabase Auth `de07a71a7245e11076c5cc385afd6cd55b71ef76` (MIT,
commercial reference in [AGENTS.md](../../AGENTS.md)); `internal/api/api.go`
(`2c3541526509817525723ffb6a90f37f05d3ba5c`) configures CORS as a separate
HTTP middleware. Identity retains its own exact-origin, no-credentials policy;
it does not copy GoTrue's credentialed CORS or source.

The reference browser API transport also explicitly omits ambient
credentials, including when API and product share an origin. Protected
requests still supply their explicit session bearer and public requests
remain unauthenticated. The transport fixture checks the fetch options
and that the request is sent once; independently configured product
adapters are outside this reference check.
