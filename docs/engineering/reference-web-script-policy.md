# Reference web script policy (42, 81)

The built Identity web reference now carries its own enforced script
policy in the document head. The policy permits same-origin script
files, excludes inline scripts and string evaluation, disallows
plug-in objects and prevents an injected base URL. This is a baseline
defence for the reference document, not complete XSS prevention. It
does not change API CORS, provider connections, hosted routes,
embedders' documents or the Flutter app. Local Vite React refresh
remains available in development without loosening the built policy.

## References

- Reviewed [Next.js's CSP example](https://github.com/vercel/next.js/blob/497ec6aa08a33f9e2d65a5c8461f550c2549d3e6/examples/with-strict-csp/middleware.js)
  at commit `497ec6aa08a33f9e2d65a5c8461f550c2549d3e6` (example blob
  `88fc0266788c67883ff529138aa2fe955fa96cca`, MIT license blob
  `5948ee9bd0de5064423688a2967ab3111c2658ed`). It separates production
  script controls from development and disallows plug-in objects.
  [Commercial evidence](https://vercel.com/customers/how-a-global-agency-built-a-web-innovation-engine-in-two-months)
  identifies a Next.js user on Vercel's enterprise plan. No Next.js source
  was copied, and this static build does not use Next.js's per-request
  nonce or dynamic headers.
- Reviewed locked Vite 6.4.6 `dist/node/chunks/dep-Cohbwjf9.js` SHA-256
  `fa53d1dc4b52f57e9a933248f51be9e22964aefd4ce9d0e4a0992ab8287245b2`
  for its HTML transform and head tag injection. The plugin uses the
  existing build-only hook; no dependency or lockfile change.
- [CSP3 meta policy rules](https://www.w3.org/TR/CSP3/#meta-element)
  describe the controls available in the document and why this cannot
  replace an HTTP header for framing or report-only testing.

## Qualification boundary

The offline test invokes the actual Vite build and verifies that the
emitted HTML contains the expected policy before its own external
bundled script. It also verifies that the development config still
selects React refresh, without the production policy plugin.
A production hosting review must still verify the real response
headers and entry/callback documents, trusted same-origin asset
serving, the actual browser sign-in and recovery flows, framing,
and product-specific policies. Do not assume that passing the artifact
test protects a host that serves other content or embeds the SDK.
No deployment or provider change was made.

## Evidence checkpoint: static-build drift only

Compared builds of the pre-policy source (`52db3cd739e7dbdff837820bffd6642792cdac8b`)
and the exact policy candidate merged by #155
(`db253701428338a1043a372248bc601eed1b7cb7`, byte-identical to its merge tree).
Node 22.23.5 and npm 10.9.9 were used with the unchanged web lockfile.
Every emitted JS/CSS asset matched byte-for-byte. Removing only the
inserted CSP meta element and its inserted line breaks made the two
HTML files identical. Existing runtime source, provider configuration,
component locks and shared workflows were unchanged through #156.

The exact [main web job](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47336985008/job/145054770526)
passed the production policy placement and unaffected-development tests
(64 web tests), and the [main backend job](https://github.com/Anselm04/TrillionAI-Identity/actions/runs/47336985008/job/145054771068)
passed the loopback account HTTP checks for no-store, nosniff, API CSP
and HSTS. The 56 affected review scopes were checked for this build
delta only; the previous requirement-specific executions remain in
the archived reviews. ID-081 retains its passing API evidence; the wider
header requirement remains partial. No new provider, mounted browser
or hosted qualification is claimed.

## Portable HTTP header policy (81)

The production build emits `web/dist/identity-response-headers.json` for
the **dedicated, top-level reference Identity document**. It is a contract
for an existing host to adopt, not an automatically applied configuration.
The HTML policy shares the existing script directives and adds response-only
`frame-ancestors 'none'` (with `X-Frame-Options: DENY`), `no-referrer`,
`nosniff`, and `no-store`. It intentionally leaves provider connections
unchanged and does not replace API or product policies. Rechecked the exact
Next.js middleware cited above for the response-header placement and the
[W3C framing rule](https://www.w3.org/TR/2026/WD-CSP3-20261027/#directive-frame-ancestors)
for why the existing HTML meta policy cannot serve this purpose. No source
was copied or dependency added.

Apply `html` to every reference HTML entry or fallback, including callbacks
and direct loads of deep links. Apply the same policy to reference callback
redirects and error responses. Configure any proxy/CDN to honour `no-store`
on each of these paths, including query-bearing requests; do not cache by
file extension or SPA rewrite order. Apply `staticAssets` only to real build
assets and serve the correct media types. Keep unrelated content off the
reference origin. This contract does not set HSTS, TLS, cross-origin API
settings, CDN behavior, or host logging rules. Hosts must independently
avoid logging callback secrets. It does not apply to a product's document
just because it imports the Identity SDK.

The web regression serves actual generated HTML and JS on loopback, applies
the exact generated policy, and verifies HTTP GET and HEAD on the reference
landing, signup verification, password reset, assisted reset, email link,
and OAuth consent paths. It also checks uncached redirect and error
responses and preserves the host's separate asset-caching choice. It is not
a check of a hosted reverse proxy, an external callback, installed product
headers, or browser behavior on real hosted origins. No host or provider
configuration was changed.
