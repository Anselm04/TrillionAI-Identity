# Optional privileged route network policy (ID 78)

Identity can optionally require verified owner and administrator requests
to originate from configured IPv4 or IPv6 networks. Set
`IDENTITY_PRIVILEGED_NETWORKS` to a comma-separated list of explicit
CIDRs. It is off by default. Invalid or blanket CIDRs are rejected at
startup. The reference policy applies only to routes that already require
owner or administrator authorization; it never replaces a session, role,
verified contact or MFA check. Ordinary customer routes, including normal
sign-out, are unaffected.

The source comes from the existing Express trusted-proxy policy; this
feature does not consume raw forwarded headers separately. Verify actual
proxy topology, ingress restrictions and owner recovery access before
enabling it. An operator who configures the wrong network can block their
own privileged routes. No addresses or network rules are sent in an
HTTP denial, no new telemetry is stored, and no environment is configured
by this merge.

Reference-first: reviewed locked Express 4.22.3 `lib/request.js`
(`req.ip` delegates to `proxyaddr` with Express's trusted proxy function)
and [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies.html).
Reviewed official [Node 22 net.BlockList matching](https://nodejs.org/docs/latest-v22.x/api/net.html#blocklistcheckaddress-type)
and checked IPv4-mapped behavior on the pinned runtime. This policy
deliberately separates address families so an IPv6 rule does not implicitly
permit an IPv4-mapped source. No reference code was copied.

The checked fixture exercises both address families, mapped forms,
rejection of invalid configuration, an owner route inside/outside the
explicit network and a synthetic trusted proxy chain. The same account
retains ordinary access outside the network. Actual hosted ingress and
operator activation remain separate.

For a disposable provider integration check, run
`bash scripts/qualify-email-change-loopback.sh --qualify-api-privileged-networks`
with the pinned local qualification tools. The fixture uses synthetic accounts
and real Supabase Auth, PostgREST and PostgreSQL. A freshly MFA-verified owner
can reach the owner route from the allowed test network. The same owner is
denied from a separate test source and retains ordinary account access. This
does not verify a hosted ingress or enable the policy anywhere.
