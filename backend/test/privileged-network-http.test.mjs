import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("an opt-in privileged network policy restricts owner operations but preserves account access", async t => {
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://identity.invalid",SUPABASE_URL:"https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"local",TRUST_PROXY_HOPS:"1",IDENTITY_PRIVILEGED_NETWORKS:"192.0.2.0/24",
  });
  const user={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",email:"synthetic@example.invalid",
    email_confirmed_at:"2026-01-01T00:00:00Z",factors:[{id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",factor_type:"totp",status:"verified"}]};
  const u={sub:user.id,session_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",aal:"aal2",
    amr:[{method:"totp",timestamp:Math.floor(Date.now()/1000)}]};
  const token="header."+Buffer.from(JSON.stringify(u)).toString("base64url")+".fixture";
  const loopback=globalThis.fetch;
  globalThis.fetch=async (input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.origin,"https://auth.invalid");
    if(url.pathname==="/auth/v1/user")return Response.json(user);
    if(url.pathname==="/rest/v1/rpc/identity_session_active")return Response.json(true);
    assert.equal(url.pathname,"/rest/v1/identity_global_roles");
    return Response.json([{role:"owner"}]);
  };
  t.after(()=>{globalThis.fetch=loopback;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const get=(path,source)=>loopback("http://127.0.0.1:"+server.address().port+path,{
    headers:{authorization:"Bearer "+token,...(source?{"x-forwarded-for":source}:{})},
  });
  const denied=await get("/owner/ping","198.51.100.15");
  assert.equal(denied.status,403);
  assert.deepEqual(await denied.json(),{error:"privileged_network_required"});
  const outside=await get("/owner/ping","192.0.2.16, 198.51.100.15");
  assert.equal(outside.status,403,"use the one trusted fixture hop, not a supplied first value");
  const allowed=await get("/owner/ping","192.0.2.16");
  assert.equal(allowed.status,200);
  assert.deepEqual(await allowed.json(),{ok:true});
  const account=await get("/me","198.51.100.15");
  assert.equal(account.status,200,"ordinary account routes are outside the optional policy");
  assert.equal((await account.json()).id,user.id);
});
