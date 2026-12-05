# Backend Auth endpoint and browser origin configuration

The environment boundary in `backend/src/config.ts` accepted HTTPS provider
URLs with query strings, fragments and user information. Direct Auth calls
in `backend/src/server.ts` append the endpoint to that base, whereas the SDK
resolves relative endpoints. The two callers require the same unambiguous
provider base. The browser allowlist also accepted arbitrary literal
entries outside production. Invalid configuration should fail at startup.

Inspected `supabase/supabase-js` at tag `v2.57.0` (commit `4ae856c84bc572903ae0510fa6d95b5700772096`),
`src/SupabaseClient.ts` (MIT, Supabase commercial evidence in AGENTS.md).
The constructor ensures a trailing slash then resolves Auth and REST sibling
paths against a parsed URL. Identity rejects parameters unrelated to the base,
retains an optional HTTPS gateway path, and strips trailing slashes so its raw
Auth calls resolve beneath the same base. No upstream source was copied.

Configure `SUPABASE_URL` as the project or gateway's HTTPS base URL.
Configure `APP_URL` as the primary web application URL. Add other allowed
browser origins to `ALLOWED_ORIGINS` as a comma-separated list of scheme,
host and optional port. Additional origins may use HTTP in development.
Production continues to require HTTPS and shared rate limiting. Native and
server integrations that do not send an Origin header continue to use the
existing bearer-based authentication.

Against baseline `03dd8190617811a9d9aaa5e4ef7d8fc8d4509d3e`, regressions
reproduced acceptance of a query-bearing provider URL and a literal
`null` browser origin in development. After the fix, the startup and HTTP
origin regressions passed with the backend typecheck and production build.
