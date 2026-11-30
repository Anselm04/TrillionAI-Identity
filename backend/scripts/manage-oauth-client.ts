import { z } from "zod";
import { config } from "../src/config.js";
import { redirectUri } from "../src/developer-client.js";
import { managedOAuthProvider } from "../src/managed-oauth-provider.js";
import { admin } from "../src/supabase.js";

const uuid = z.string().uuid();
const argsSchema = z.tuple([
  z.enum(["provision", "recover", "configuration", "revoke"]), uuid, uuid,
]).rest(uuid);
const entrySchema = z.object({
  id: uuid,
  name: z.string().min(1).max(100),
  redirect_uris: z.array(redirectUri).min(1).max(10)
    .refine(callbacks => new Set(callbacks).size === callbacks.length),
  oauth_state: z.enum(["unmanaged", "provisioning", "active", "revoking", "revoked"]),
  oauth_issuer: z.string().nullable(),
  oauth_client_id: uuid.nullable(),
  revoked_at: z.string().nullable(),
});

async function main() {
  const parsed = argsSchema.safeParse(process.argv.slice(2));
  if (!parsed.success || parsed.data.length !== (parsed.data[0] === "recover" ? 4 : 3)) {
    console.error("Usage: npm run manage-oauth-client -- <provision|recover|configuration|revoke> <org-id> <registry-id> [provider-id for recover]");
    return 1;
  }
  const [action, organisationId, registryId, recoveryId] = parsed.data;
  const provider = managedOAuthProvider(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY);

  async function load() {
    const { data, error } = await admin.from("identity_developer_clients")
      .select("id,name,redirect_uris,oauth_state,oauth_issuer,oauth_client_id,revoked_at")
      .eq("organisation_id", organisationId).eq("id", registryId).eq("client_type", "public")
      .abortSignal(AbortSignal.timeout(5000)).maybeSingle();
    if (error || !data) throw Error("Unable to load the organisation's public client.");
    return entrySchema.parse(data);
  }

  async function advance(step: string, clientId?: string) {
    const { data, error } = await admin.rpc("identity_advance_managed_oauth", {
      p_org: organisationId, p_registry: registryId, p_issuer: provider.issuer,
      p_action: step, p_client: clientId ?? null,
    }).abortSignal(AbortSignal.timeout(5000));
    if (error || !data) throw Error("Registry transition could not be confirmed. Read the registry state before retrying.");
    return entrySchema.parse(data);
  }

  let entry = await load();
  if (entry.oauth_issuer !== null && entry.oauth_issuer !== provider.issuer) {
    throw Error("The client belongs to a different Supabase project.");
  }
  const registrationName = `${entry.name} [Identity ${entry.id}]`;

  if (action === "provision" && entry.oauth_state !== "active") {
    let clientId: string;
    if (entry.oauth_state === "provisioning") {
      clientId = await provider.findPending(registrationName, entry.redirect_uris);
    } else {
      if (entry.oauth_state !== "unmanaged" || entry.revoked_at) {
        throw Error("Registration cannot be started.");
      }
      entry = await advance("provision");
      clientId = await provider.provision(registrationName, entry.redirect_uris);
    }
    try {
      entry = await advance("bind", clientId);
    } catch {
      console.error(`Provider client ${clientId} was created. Use recover with that provider ID if the registry is still provisioning.`);
      throw Error("Provider registration binding could not be confirmed.");
    }
  }

  if (action === "recover") {
    if (!recoveryId || entry.oauth_state !== "provisioning") throw Error("The registry has no pending provision.");
    await provider.verify(recoveryId, registrationName, entry.redirect_uris);
    entry = await advance("bind", recoveryId);
  }

  if (action === "revoke") {
    if (entry.oauth_state === "revoked") return 0;
    if (entry.oauth_state === "active") entry = await advance("revoke");
    if (entry.oauth_state !== "revoking" || !entry.oauth_client_id) throw Error("No managed OAuth client is available to revoke.");
    await provider.revoke(entry.oauth_client_id);
    try {
      await advance("finish_revoke", entry.oauth_client_id);
    } catch (error) {
      if ((await load()).oauth_state !== "revoked") throw error;
    }
    return 0;
  }

  if (entry.oauth_state !== "active" || !entry.oauth_client_id) throw Error("No active managed registration.");
  await provider.verify(entry.oauth_client_id, registrationName, entry.redirect_uris);
  const latest = await load();
  if (latest.oauth_state !== "active" || latest.oauth_client_id !== entry.oauth_client_id) {
    throw Error("Registry changed while verifying OAuth configuration.");
  }
  console.info(JSON.stringify({
    issuer: provider.issuer, clientId: entry.oauth_client_id, redirectUris: entry.redirect_uris,
  }));
  return 0;
}

main().then(code => { process.exitCode = code; }).catch(error => {
  console.error(error instanceof z.ZodError ? "Unrecognized provider or registry response."
    : error instanceof Error ? error.message : "OAuth lifecycle operation failed.");
  process.exitCode = 1;
});
