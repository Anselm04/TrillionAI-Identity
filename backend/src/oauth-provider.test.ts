import { describe,it,expect,vi } from "vitest";
import { createOAuthProvider } from "./oauth-provider.js";
const id="9a8b7c6d-5e4f-4a2b-8c1d-9e8f7a6b5c4d";
const metadata={name:"Internal app",client_type:"public" as const,redirect_uris:["https://app.example/callback"]};
const record={...metadata,client_id:id,token_endpoint_auth_method:"none"};
const options={supabaseUrl:"https://provider.example",serviceKey:"test-only-secret"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
describe("OAuth provider contract",()=>{
 it("registers only the expected public client at the pinned admin endpoint",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json(record,201));
  const adapter=createOAuthProvider({...options,fetcher});
  expect(await adapter.register(metadata)).toEqual({providerClientId:id});
  const [url,init]=fetcher.mock.calls[0]!;
  expect(url).toBe("https://provider.example/auth/v1/admin/oauth/clients");
  expect(init?.method).toBe("POST");
  expect(init?.redirect).toBe("error");
  expect(init?.headers).toMatchObject({Authorization:"Bearer test-only-secret",apikey:"test-only-secret"});
  expect(JSON.parse(init?.body as string)).toEqual({...metadata,token_endpoint_auth_method:"none"});
 });
 it("verifies the exact registered id and callback set",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json(record));
  expect(await createOAuthProvider({...options,fetcher}).verifyRegistration(id,metadata)).toEqual({providerClientId:id});
  expect(fetcher.mock.calls[0]![0]).toBe("https://provider.example/auth/v1/admin/oauth/clients/"+id);
 });
 it.each([{...record,redirect_uris:["https://evil.example/callback"]},{...record,client_type:"confidential"},{...record,client_secret:"unexpected"},{...record,client_id:"invalid"},{...record,token_endpoint_auth_method:"client_secret_basic"}])("rejects mismatched provider records",async value=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json(value));
  await expect(createOAuthProvider({...options,fetcher}).register(metadata)).rejects.toMatchObject({outcome:"mismatch"});
 });
 it("rejects duplicate callbacks, confidential metadata and invalid ids before network",async()=>{
  const fetcher=vi.fn<typeof fetch>();
  const adapter=createOAuthProvider({...options,fetcher});
  await expect(adapter.register({...metadata,redirect_uris:[metadata.redirect_uris[0]!,metadata.redirect_uris[0]!]})).rejects.toThrow();
  await expect(adapter.register({...metadata,client_type:"confidential" as "public"})).rejects.toThrow();
  await expect(adapter.revoke("../users")).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
 });
 it("does not retry ambiguous provider failures or expose raw errors",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockRejectedValue(Error("sensitive response"));
  await expect(createOAuthProvider({...options,fetcher}).register(metadata)).rejects.toThrow("oauth_provider_unknown");
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("distinguishes explicit rejection from server failure",async()=>{
  for(const [status,outcome] of [[403,"rejected"],[503,"unknown"]] as const){
   const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json({},status));
   await expect(createOAuthProvider({...options,fetcher}).register(metadata)).rejects.toMatchObject({outcome});
  }
 });
 it("revokes idempotently on absence but not on provider outage",async()=>{
  const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:404})).mockResolvedValueOnce(json({},503));
  const adapter=createOAuthProvider({...options,fetcher});
  await adapter.revoke(id);await adapter.revoke(id);
  await expect(adapter.revoke(id)).rejects.toMatchObject({outcome:"unknown"});
  expect(fetcher.mock.calls.every(([,init])=>init?.method==="DELETE")).toBe(true);
 });
 it.each(["http://provider.example","https://user@provider.example","https://provider.example/custom","https://provider.example/?x=1"])("rejects unsafe origin %s",supabaseUrl=>{
  expect(()=>createOAuthProvider({...options,supabaseUrl})).toThrow("invalid_oauth_provider_origin");
 });
});
