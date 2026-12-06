import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("protected account reads distinguish unavailable dependencies from rejected sessions", async t => {
  Object.assign(process.env, {
    NODE_ENV:"test",APP_URL:"https://app.invalid",SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-key",
    IDENTITY_RATE_MODE:"local",
  });
  const account={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",email:"fixture@example.invalid",email_confirmed_at:"2026-01-01T00:00:00Z"};
  const claims={sub:account.id,session_id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",aal:"aal1",amr:[]};
  let bearer="header."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
  const loopback=globalThis.fetch;
  let mode="healthy", validated=0, sessions=0, roles=0;
  let aborted=false;
  globalThis.fetch=async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.origin,"https://provider.invalid");
    assert.ok(init?.signal instanceof AbortSignal);
    if(url.pathname==="/auth/v1/user"){
      validated++;
      assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+bearer);
      if(mode==="bad-token")return Response.json({error_code:"bad_jwt"},{status:401});
      if(mode==="provider-busy")return Response.json({error_code:"over_request_rate_limit"},{status:429});
      if(mode==="provider-outage")throw new TypeError("synthetic provider outage");
      return Response.json(account);
    }
    if(url.pathname==="/rest/v1/rpc/identity_session_active"){
      sessions++;
      return Response.json(mode!=="revoked");
    }
    assert.equal(url.pathname,"/rest/v1/identity_global_roles");
    roles++;
    if(mode==="role-timeout"){
      return new Promise((_,reject)=>{
        const fallback=setTimeout(()=>reject(new Error("fixture deadline guard")),6000);
        init.signal.addEventListener("abort",()=>{
          clearTimeout(fallback);
          aborted=init.signal.reason?.name==="TimeoutError";
          reject(init.signal.reason);
        },{once:true});
      });
    }
    return Response.json([]);
  };
  t.after(()=>{globalThis.fetch=loopback;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const me=()=>loopback("http://127.0.0.1:"+server.address().port+"/me",{
    headers:{authorization:"Bearer "+bearer},
  });
  const healthy=await me();
  assert.equal(healthy.status,200);
  assert.equal((await healthy.json()).id,account.id);
  for(const [testMode,status,error] of [
    ["provider-outage",503,"authentication_unavailable"],
    ["provider-busy",429,"too_many_requests"],
    ["bad-token",401,"unauthenticated"],
    ["revoked",401,"session_revoked"],
    ["role-timeout",503,"authorization_unavailable"],
  ]){
    mode=testMode;
    const response=await me();
    assert.equal(response.status,status,mode);
    assert.deepEqual(await response.json(),{error});
  }
  assert.equal(validated,6);
  assert.equal(sessions,3,"failed provider verification never reaches the session store");
  assert.equal(roles,2,"revoked or unverified sessions do not reach role lookup");
  assert.equal(aborted,true,"the stalled role lookup was cancelled");

  mode="healthy";
  bearer="header."+Buffer.from(JSON.stringify({...claims,is_anonymous:true})).toString("base64url")+".fixture";
  const guest=await me();
  assert.equal(guest.status,403);
  assert.deepEqual(await guest.json(),{error:"verified_account_session_required"});
  assert.equal(sessions,3,"the original guest session does not reach account authorization");

});
