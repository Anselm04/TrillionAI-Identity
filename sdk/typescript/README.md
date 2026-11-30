# TrillionAI Identity TypeScript OAuth/OIDC client

This client implements OAuth 2.1 authorization-code **PKCE (S256)** for a **public** third-party application using the Supabase Auth OAuth server. It is not an OAuth authorization server, an OIDC ID-token verifier or a confidential-client credentials manager.

Supabase Auth issues the OAuth client ID. Identity separately stores the organisation's application metadata. For a manually registered public client, an operator can compare both records from the backend directory:

```sh
npm run reconcile-oauth-client -- <organisation-id> <registry-id> <supabase-client-id>
```

The command uses the backend's configured Supabase project and server-only service-role credential. It reads an active public registry entry scoped to the supplied organisation and checks the Supabase client's exact callback set and authorization-code settings. Confirm that the provider client belongs to the intended application before supplying its ID. A match returns the issuer, provider client ID, and allowed callback URLs for trusted application configuration. Run it after registering the client and again after any callback changes. The comparison is read-only and reflects provider metadata at the time of the check. Provisioning and revocation remain operator tasks in Supabase. When retiring a client, revoke it in Supabase as well as in Identity.

## Supported workflow

1. Register a redirect URI and public client in Supabase OAuth server configuration. Enable the OAuth server, set the Supabase Auth Site URL to the Identity web origin, and set the authorization path to `/oauth/consent`. Configure the host to serve the Identity web app at that path. For a new account, finish email verification and restart authorization from the product to obtain a fresh request.
2. Prefer `beginStoredAuthorization({registration:{issuer:TRUSTED_ISSUER,clientId:TRUSTED_CLIENT_ID,redirectUri:TRUSTED_REDIRECT_URI},storage:sessionStorage,storageKey:"oauth:tab"})` and navigate only after it resolves. This prevents redirects when transaction storage fails and refuses to overwrite a pending flow. Alternatively, call `beginAuthorization({issuer:"https://YOUR-PROJECT.supabase.co/auth/v1",clientId:"...",redirectUri:"https://your-app.example/callback"})`.
3. If using `beginAuthorization` directly, persist `transaction` under a temporary key scoped to the browser tab (for example, `sessionStorage`, not a shared localStorage key), then navigate to `authorizationUrl`.
4. On the redirect callback, prefer `exchangeStoredCallback({callbackUrl:location.href,registration:{issuer:TRUSTED_ISSUER,clientId:TRUSTED_CLIENT_ID,redirectUri:TRUSTED_REDIRECT_URI},storage:sessionStorage,storageKey:"oauth:tab"})`, which reads and removes the transaction before parsing or making network requests. Alternatively, **read and delete** the saved transaction yourself before passing it to `exchangeTrustedCallback({callbackUrl:location.href,transaction,registration:TRUSTED_REGISTRATION})`. The `TRUSTED_*` values must come from the application deployment configuration, never from the restored transaction or callback URL. This pins the OAuth token destination, public client and redirect URI against tampered browser storage. Deleting it first prevents application-level replay. Do not use the same transaction in more than one request.
5. Only use returned tokens with intended APIs. Validate ID tokens on the server using issuer, audience, signature, expiry and nonce before treating claims as authentication proof. **Do not** accept an OAuth client's token for Identity's privileged management API.

Never embed confidential client secrets in Flutter/browser apps; use a trusted server with proper client authentication. PKCE does not replace client authentication for confidential clients.

Requires modern WebCrypto, an HTTPS origin (except development loopback) and a valid Supabase OAuth server configuration. Live provider configuration and tests have not been performed.

Reference: Supabase OAuth 2.1 Flows — https://supabase.com/docs/guides/auth/oauth-server/oauth-flows

### Managed public registrations

Use the backend operator command with server-only credentials after applying the managed OAuth migration to the intended project. Start with a public developer registry entry under the intended organisation. The provider uses the registry callbacks and assigns the OAuth client ID.

- `npm run manage-oauth-client -- provision <organisation-id> <registry-id>` creates and binds the provider registration, then returns the SDK configuration. Repeating a completed provision checks and returns the existing registration.
- `npm run manage-oauth-client -- configuration <organisation-id> <registry-id>` checks the binding and re-reads the configuration.
- If provider creation is interrupted, repeat `provision` to find and bind the existing marked client. For explicit recovery, look up the manually registered client whose name ends with `[Identity <registry-id>]`. Run `npm run manage-oauth-client -- recover <organisation-id> <registry-id> <supabase-client-id>`. Recovery validates the marker and exact callback set before binding. If the provider never committed the create, reconcile the pending registry entry with the operator before attempting another create.
- `npm run manage-oauth-client -- revoke <organisation-id> <registry-id>` deletes the bound client in Supabase before finalizing revocation in the registry. Retry the same command if interrupted. Existing access tokens remain governed by provider expiry.

The organisation-facing registry API continues to manage legacy metadata entries. Managed entries require this privileged command for revocation. Existing manually registered clients can still use the read-only reconciliation command.
