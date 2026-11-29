import { z } from "zod";
import { developerClientInput } from "./developer-client.js";

// Supabase-Source-Code-Reference: apps/docs/content/guides/auth/oauth-server/
// getting-started.mdx (blob 4fd1ea40eef0783d7be7ef61b75b8de7f5e0f0c2,
// Apache-2.0 LICENSE 49ea124025275674563eeff03af0f653ca49fdc0).
// Use the documented Auth admin API; do not introduce another issuer.
// Public clients only: confidential secrets require a separate secure lifecycle.
const clientId = z.string().uuid();
const publicMetadata = developerClientInput.extend({client_type:z.literal("public")});
const providerMetadata = z.object({
  client_id:clientId, name:z.string(), redirect_uris:z.array(z.string()),
  client_type:z.literal("public"), token_endpoint_auth_method:z.literal("none"),
  client_secret:z.null().optional(),
});
export type PublicOAuthMetadata = z.infer<typeof publicMetadata>;
export class OAuthProviderError extends Error {
  constructor(readonly outcome:"rejected"|"unknown"|"mismatch") {
    super("oauth_provider_" + outcome);
  }
}
export function createOAuthProvider(options:{
  supabaseUrl:string; serviceKey:string; fetcher?:typeof fetch; timeoutMs?:number;
}) {
  const url = new URL(options.supabaseUrl);
  if(url.protocol!=="https:" || url.username || url.password || url.pathname!=="/" ||
      url.search || url.hash) throw Error("invalid_oauth_provider_origin");
  const endpoint = new URL("/auth/v1/admin/oauth/clients",url).href;
  if(!options.serviceKey.trim()) throw Error("missing_oauth_provider_key");
  const timeout = options.timeoutMs ?? 5000;
  if(!Number.isInteger(timeout)||timeout<1||timeout>30000) throw Error("invalid_oauth_provider_timeout");
  const fetcher=options.fetcher??fetch;
  async function request(method:"POST"|"GET"|"DELETE",id?:string,body?:unknown) {
    try {
      const response=await fetcher(id?endpoint+"/"+clientId.parse(id):endpoint,{
        method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(timeout),
        headers:{Authorization:"Bearer "+options.serviceKey,apikey:options.serviceKey,
          "Content-Type":"application/json",Accept:"application/json"},
        ...(body===undefined?{}:{body:JSON.stringify(body)}),
      });
      if(!response.ok) {
        if(response.status===404 && method==="DELETE") return null;
        throw new OAuthProviderError([400,401,403,404,422].includes(response.status)?"rejected":"unknown");
      }
      if(method==="DELETE") return null;
      const raw:unknown=await response.json();
      const parsed=providerMetadata.safeParse(raw);
      if(!parsed.success) throw new OAuthProviderError("mismatch");
      return parsed.data;
    } catch(error) {
      if(error instanceof OAuthProviderError) throw error;
      throw new OAuthProviderError("unknown");
    }
  }
  function verify(result:z.infer<typeof providerMetadata>|null,expected:PublicOAuthMetadata,id?:string) {
    if(!result || (id!==undefined&&result.client_id!==id) ||
      result.name!==expected.name || result.redirect_uris.length!==expected.redirect_uris.length ||
      new Set(result.redirect_uris).size!==result.redirect_uris.length ||
      !expected.redirect_uris.every(uri=>result.redirect_uris.includes(uri))) {
      throw new OAuthProviderError("mismatch");
    }
    return {providerClientId:result.client_id};
  }
  return {
    async register(input:PublicOAuthMetadata) {
      const expected=publicMetadata.parse(input);
      return verify(await request("POST",undefined,{...expected,token_endpoint_auth_method:"none"}),expected);
    },
    async verifyRegistration(id:string,input:PublicOAuthMetadata) {
      const expected=publicMetadata.parse(input);
      return verify(await request("GET",clientId.parse(id)),expected,id);
    },
    async revoke(id:string) {
      await request("DELETE",clientId.parse(id));
    },
  };
}
