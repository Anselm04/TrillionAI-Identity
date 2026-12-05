import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("recovery approval waits for confirmation and does not retry an unconfirmed response",async t=>{
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://app.invalid",SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"local",
  });
  const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const caseId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const token="header."+Buffer.from(JSON.stringify({sub:uid,session_id:session,aal:"aal2",
    amr:[{method:"totp",timestamp:Math.floor(Date.now()/1_000)}]})).toString("base64url")+".fixture";
  const originalFetch=globalThis.fetch;
  let waiting=true,aborted=false,writes=0;
  globalThis.fetch=async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://provider.invalid");
    switch(url.pathname){
      case "/auth/v1/user":
        assert.equal(new Headers(options?.headers).get("authorization"),"Bearer "+token);
        return Response.json({id:uid,email:"fixture@example.invalid",email_confirmed_at:"2026-12-05T00:00:00Z",
          factors:[{factor_type:"totp",status:"verified"}]});
      case "/rest/v1/rpc/identity_session_active":
        assert.deepEqual(JSON.parse(options.body),{p_user:uid,p_session:session});
        return Response.json(true);
      case "/rest/v1/identity_global_roles":
        assert.equal(url.searchParams.get("user_id"),"eq."+uid);
        return Response.json([{role:"owner"}]);
      case "/rest/v1/rpc/identity_approve_mfa_recovery":
        writes++;
        assert.deepEqual(JSON.parse(options.body),{p_actor:uid,p_session:session,p_case:caseId});
        assert.ok(options.signal instanceof AbortSignal);
        if(waiting)return new Promise((_,reject)=>options.signal.addEventListener("abort",()=>{
          aborted=true;reject(options.signal.reason);
        },{once:true}));
        return Response.json(true);
      default:assert.fail("Unexpected synthetic request "+url.pathname);
    }
  };
  t.after(()=>{globalThis.fetch=originalFetch;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const confirm=()=>originalFetch("http://127.0.0.1:"+server.address().port+"/owner/mfa-recovery/requests/"+caseId+"/approve",{
    method:"POST",headers:{"authorization":"Bearer "+token,"content-type":"application/json"},
    body:JSON.stringify({confirm:"APPROVE"}),
  });
  const unavailable=await confirm();
  assert.equal(unavailable.status,503);
  assert.deepEqual(await unavailable.json(),{error:"recovery_approval_unavailable"});
  assert.equal(aborted,true);
  assert.equal(writes,1);
  waiting=false;
  const confirmed=await confirm();
  assert.equal(confirmed.status,201);
  assert.deepEqual(await confirmed.json(),{decision:"approved",mfaChanged:false,unlockAuthorized:false});
  assert.equal(writes,2);
});
