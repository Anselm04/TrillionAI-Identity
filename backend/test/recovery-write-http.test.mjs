import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("recovery intake, approval and preview require a timely provider response",async t=>{
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://app.invalid",SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"local",
  });
  const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const caseId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const claimant="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const token="header."+Buffer.from(JSON.stringify({sub:uid,session_id:session,aal:"aal2",
    amr:[{method:"totp",timestamp:Math.floor(Date.now()/1_000)}]})).toString("base64url")+".fixture";
  const intakeToken="header."+Buffer.from(JSON.stringify({sub:uid,session_id:session,aal:"aal1",
    amr:[{method:"password",timestamp:Math.floor(Date.now()/1_000)}]})).toString("base64url")+".fixture";
  const originalFetch=globalThis.fetch;
  let waiting=true,aborted=false,writes=0;
  let intakeMode="stalled",intakes=0,intakeAborted=false;
  let previewMode="ineligible",previews=0,reads=0,previewSignal,inventoryAborted=false;
  globalThis.fetch=async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://provider.invalid");
    switch(url.pathname){
      case "/auth/v1/user":
        assert.ok([token,intakeToken].some(bearer=>new Headers(options?.headers).get("authorization")==="Bearer "+bearer));
        return Response.json({id:uid,email:"fixture@example.invalid",email_confirmed_at:"2026-12-05T00:00:00Z",
          factors:[{id:claimant,factor_type:"totp",status:"verified"}]});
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
      case "/rest/v1/rpc/identity_request_mfa_recovery":
        intakes++;
        assert.deepEqual(JSON.parse(options.body),{p_actor:uid,p_session:session,p_role:"owner"});
        assert.ok(options.signal instanceof AbortSignal);
        if(intakeMode==="stalled")return new Promise((_,reject)=>options.signal.addEventListener("abort",()=>{
          intakeAborted=true;reject(options.signal.reason);
        },{once:true}));
        return Response.json(intakeMode==="confirmed");
      case "/rest/v1/rpc/identity_preview_mfa_recovery_reset":
        previews++;
        assert.deepEqual(JSON.parse(options.body),{p_actor:uid,p_session:session,p_case:caseId});
        previewSignal=options.signal;
        assert.ok(previewSignal instanceof AbortSignal);
        return Response.json(previewMode==="ineligible"?null:claimant);
      case "/auth/v1/admin/users/"+claimant+"/factors":
        reads++;
        assert.equal(options?.method,"GET");
        assert.equal(options?.redirect,"error");
        assert.equal(options?.signal,previewSignal);
        if(previewMode==="stalled")return new Promise((_,reject)=>options.signal.addEventListener("abort",()=>{
          inventoryAborted=true;reject(options.signal.reason);
        },{once:true}));
        return Response.json([{id:claimant,factor_type:"totp",status:"verified", secret:"not-returned"}]);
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
  const preview=()=>originalFetch("http://127.0.0.1:"+server.address().port+"/owner/mfa-recovery/requests/"+caseId+"/reset-preview",{
    headers:{"authorization":"Bearer "+token},
  });
  const ineligible=await preview();
  assert.equal(ineligible.status,409);
  assert.equal(reads,0);
  previewMode="stalled";
  const inventoryUnavailable=await preview();
  assert.equal(inventoryUnavailable.status,503);
  assert.deepEqual(await inventoryUnavailable.json(),{error:"recovery_reset_preview_unavailable"});
  assert.equal(inventoryAborted,true);
  assert.equal(reads,1);
  previewMode="available";
  const inventoryReady=await preview();
  assert.equal(inventoryReady.status,200);
  assert.deepEqual(await inventoryReady.json(),{totpCount:1,otherFactorCount:0,mfaChanged:false,unlockAuthorized:false});
  assert.equal(reads,2);
  assert.equal(previews,3);
  const intake=()=>originalFetch("http://127.0.0.1:"+server.address().port+"/account/mfa/recovery-request",{
    method:"POST",headers:{"authorization":"Bearer "+intakeToken,"content-type":"application/json"},body:"{}",
  });
  const intakeUnavailable=await intake();
  assert.equal(intakeUnavailable.status,503);
  assert.deepEqual(await intakeUnavailable.json(),{error:"recovery_intake_unavailable"});
  assert.equal(intakeAborted,true);
  assert.equal(intakes,1);
  intakeMode="unconfirmed";
  assert.equal((await intake()).status,503);
  intakeMode="confirmed";
  const intakeConfirmed=await intake();
  assert.equal(intakeConfirmed.status,202);
  assert.deepEqual(await intakeConfirmed.json(),{
    requested:true,message:"Recovery request recorded. Access remains protected by MFA.",
  });
  assert.equal(intakes,3);
});
