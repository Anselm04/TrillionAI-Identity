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
