# Bounded recovery factor preview

The owner-only read-only reset preview now shares a four-second provider
deadline between the existing eligibility RPC and Supabase Auth's
factor listing. Identity reports unavailable rather than returning
unconfirmed counts. The SDK request does not follow redirects. The
existing eligibility check, redacted counts, and reset behavior are unchanged.

Reference: the installed @supabase/auth-js 2.71.1 (MIT),
`src/GoTrueAdminApi.ts` `_listFactors` and `src/lib/fetch.ts`
`_handleRequest`, use the existing Admin MFA GET and the injected
fetch. Supabase commercial evidence is recorded in AGENTS.md. Retained
that operation and provider authority; no upstream code copied.
