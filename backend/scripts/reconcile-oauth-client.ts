import { z } from "zod";
import { config } from "../src/config.js";
import { reconcilePublicOAuthClient } from "../src/oauth-client-reconciliation.js";
import { admin } from "../src/supabase.js";

async function main() {
  const args = z.tuple([z.string().uuid(), z.string().uuid(), z.string().uuid()])
    .safeParse(process.argv.slice(2));
  if (!args.success) {
    console.error("Usage: npm run reconcile-oauth-client -- <organisation-id> <registry-id> <supabase-client-id>");
    return 1;
  }

  const [organisationId, registryId, clientId] = args.data;
  const { data, error } = await admin.from("identity_developer_clients")
    .select("redirect_uris")
    .eq("organisation_id", organisationId)
    .eq("id", registryId)
    .eq("client_type", "public")
    .is("revoked_at", null)
    .abortSignal(AbortSignal.timeout(5_000))
    .maybeSingle();
  if (error || !data) {
    console.error("Unable to read an active public registry client for the supplied organisation.");
    return 1;
  }

  const result = await reconcilePublicOAuthClient({
    supabaseUrl: config.SUPABASE_URL,
    serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
    clientId,
    redirectUris: data.redirect_uris,
  });
  if (result !== "match") {
    console.error({
      mismatch: "Supabase OAuth client metadata does not match the public registry entry.",
      missing: "Supabase OAuth client unavailable at the configured project. Check the client ID and OAuth server configuration.",
      unavailable: "Unable to verify the Supabase OAuth client.",
    }[result]);
    return 1;
  }

  console.info(JSON.stringify({
    issuer: new URL("/auth/v1", config.SUPABASE_URL).href,
    clientId,
    redirectUris: data.redirect_uris,
  }));
  return 0;
}

main().then(code => { process.exitCode = code; }).catch(() => {
  console.error("OAuth client reconciliation failed.");
  process.exitCode = 1;
});
