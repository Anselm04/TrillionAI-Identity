import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("username sign-in stays bound to its mapped customer and recovery codes cannot authorize an owner", async t => {
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://identity.invalid",SUPABASE_URL:"https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"shared",IDENTITY_RATE_SECRET:"fixture-only-for-offline-credential-controls",
    IDENTITY_CUSTOMER_USERNAME:"true",IDENTITY_CUSTOMER_RECOVERY_CODES:"true",
  });
  const userId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const other="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const sessionId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const factorId="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const user={id:userId,email:"fixture@example.invalid",email_confirmed_at:"2026-01-01T00:00:00Z",
    factors:[{id:factorId,factor_type:"totp",status:"verified"},{id:factorId,factor_type:"recovery_code",status:"verified"}]};
  const stamp=Math.floor(Date.now()/1000);
  const token=(method,subject=userId)=>"header."+Buffer.from(JSON.stringify({
    sub:subject,session_id:sessionId,aal:method==="password"?"aal1":"aal2",
    amr:[{method,timestamp:stamp}],
  })).toString("base64url")+".fixture";
  let providerSubject=userId, role=[], revoked=0, verify=0;
  const loopback=globalThis.fetch;
  globalThis.fetch=async (input,init)=>{
    const request=new Request(input,init);
    const url=new URL(request.url);
    assert.equal(url.origin,"https://auth.invalid");
    if(url.pathname.startsWith("/rest/v1/rpc/identity_rate_"))return Response.json({
      allowed:true,remaining:12,reset_epoch:Math.floor(Date.now()/1000)+900,
    });
    if(url.pathname==="/rest/v1/rpc/identity_resolve_customer_username"){
      const {p_username}=await request.json();
      return Response.json(p_username==="sample_username"?{user_id:userId,email:user.email}:null);
    }
    if(url.pathname==="/auth/v1/token"){
      const {email,password}=await request.json();
      assert.equal(email,user.email);
      assert.equal(password,"fixture-password");
      return Response.json({user:{...user,id:providerSubject},access_token:token("password",providerSubject),
        refresh_token:"fixture-refresh-credential",expires_in:3600});
    }
    if(url.pathname==="/auth/v1/logout"){ revoked++; return new Response(null,{status:204}); }
    if(url.pathname==="/auth/v1/user")return Response.json(user);
    if(url.pathname==="/rest/v1/rpc/identity_session_active")return Response.json(true);
    if(url.pathname==="/rest/v1/identity_global_roles")return Response.json(role);
    if(url.pathname==="/rest/v1/identity_audit_log")return new Response(null,{status:201});
    if(url.pathname==="/auth/v1/factors/recovery-codes/verify"){
      verify++;
      assert.equal(request.headers.get("authorization"),"Bearer "+token("password"));
      assert.equal(request.headers.get("apikey"),"offline-public-key");
      assert.deepEqual(await request.json(),{code:"synthetic-code"});
      return Response.json({access_token:token("mfa/recovery_code"),refresh_token:"fixture-recovery-refresh"});
    }
    assert.fail(url.pathname);
  };
  t.after(()=>{globalThis.fetch=loopback;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port;
  const post=(path,body,credential)=>loopback(url+path,{method:"POST",headers:{
    "content-type":"application/json",...(credential?{authorization:"Bearer "+credential}:{}),
  },body:JSON.stringify(body)});
  const unknown=await post("/auth/login/username",{username:"unknown",password:"fixture-password"});
  assert.equal(unknown.status,401);
  assert.deepEqual(await unknown.json(),{error:"invalid_credentials"});
  const login=await post("/auth/login/username",{username:" Sample_Username ",password:"fixture-password"});
  assert.equal(login.status,200);
  assert.equal((await login.json()).access_token,token("password"));
  providerSubject=other;
  const mismatch=await post("/auth/login/username",{username:"sample_username",password:"fixture-password"});
  assert.equal(mismatch.status,401);
  assert.equal(revoked,1);

  const recovery=await post("/account/mfa/recovery-codes/verify",{code:"synthetic-code"},token("password"));
  assert.equal(recovery.status,200);
  const {access_token}=await recovery.json();
  const profile=await loopback(url+"/me",{headers:{authorization:"Bearer "+access_token}});
  assert.equal((await profile.json()).id,userId);
  const change=await post("/account/mfa/recovery-codes/regenerate",{},access_token);
  assert.equal(change.status,401);
  role=[{role:"owner"}];
  const denial=await loopback(url+"/owner/ping",{headers:{authorization:"Bearer "+access_token}});
  assert.equal(denial.status,401);
  const ownerRecovery=await post("/account/mfa/recovery-codes/verify",{code:"synthetic-code"},token("password"));
  assert.equal(ownerRecovery.status,403);
  assert.equal(verify,1);
});
