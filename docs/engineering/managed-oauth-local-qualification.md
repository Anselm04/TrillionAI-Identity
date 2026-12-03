# Managed public OAuth registration: local provider verification

Inspected the pinned Supabase Auth MIT revision
`de07a71a7245e11076c5cc385afd6cd55b71ef76`, OAuth admin registration
and deletion handlers in `internal/api/oauthserver/handlers.go`
(blob `bd93f7801f0088b6e53fd8ec9190c24ea4f56960`) and the supporting
service (blob `d083d5f85558a6cccf4fa232a9792789238cde67`).
License and commercial references are recorded in AGENTS.md. No
upstream code was copied.

With the pinned [disposable API stack](api-session-inventory-qualification.md)
and a compiled local backend, run:

```sh
bash scripts/qualify-email-change-loopback.sh --include-managed-oauth
```

The actual Identity API creates a synthetic organisation and its public
client metadata. The repository's actual operator command provisions an
allowlisted callback in Supabase Auth and binds the provider ID; repeating
provision and reading configuration returns the same public client and
exact callback. After repeated revocation, the provider's admin read
returns not found and the Identity registration is marked revoked.
All writes use a disposable local database and provider.

This is evidence of the registration and revocation lifecycle. It does
not establish interactive consent, authorization-code or ID-token
redemption, product callback acceptance, or hosted provider status.

## Disposable OAuth consent and PKCE (32, 83)

Reinspected the same Supabase Auth MIT revision for consent and redirect
binding in `internal/api/oauthserver/authorize.go` (blob
`2addacfdaa4b47e8853bfdace20ce6bef7fcbba6`) and the token and UserInfo
handlers (blob above). The qualification runs the existing Identity consent
client and the public-client TypeScript SDK, without copying provider code.

Run `bash scripts/qualify-email-change-loopback.sh --include-oauth-consent`
with the same pinned stack. A synthetic public client and verified synthetic
account exercise the exact registered HTTPS callback. Denying consent clears
the pending transaction and sends no token request. Explicitly approving a
fresh request exchanges the returned code through the SDK, and the provider
UserInfo response identifies the intended verified account. Consuming the
saved transaction means a repeated callback makes no further token request.

This uses OAuth's explicit `email` scope, not `openid`: the disposable
provider here uses symmetric signing, while the pinned provider requires
asymmetric signing for ID tokens. It neither validates OIDC ID tokens nor
changes the SDK's default scopes. No rendered browser, signed device,
live hosting, or actual product callback was qualified.

## Disposable OpenID signature and claims

The pinned provider's discovery and key publication are implemented in
`internal/api/jwks.go` (blob `0ca0bb4b65b74fe90eb3f07b25ac2d359b117d86`),
with key parsing in `internal/conf/jwk.go` (blob
`cb74b343f31d29dc69f3efc576d536cfa8459704`) and ID-token signing in
`internal/tokens/service.go` (blob `6cf445cf119011a036cf8e3166329918aa91cceb`).
No upstream implementation was copied.

Run `bash scripts/qualify-email-change-loopback.sh --include-oidc-claims`.
This mode generates a fresh, disposable ES256 signing key for the local
provider and asks for `openid email`. The existing consent/PKCE flow
receives an ID token. The fixture, not the application SDK, verifies the
signature against discovery from the exact configured local issuer and
checks the issuer, OAuth client audience, synthetic subject, verified
email, and expiry. No keys or credentials become test artifacts.

This is a provider interoperability check. It does not add a production
ID-token verifier, check a product's nonce policy, or establish hosted
issuance, real browser or device callbacks, or federation acceptance.
