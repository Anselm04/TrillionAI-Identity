import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("reversible soft deletion needs exact confirmation and current password before applying a customer hold", async t => {
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://identity.invalid",SUPABASE_URL:"https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"local",IDENTITY_OWNER_CUSTOMER_SUSPENSION:"true",
    IDENTITY_CUSTOMER_SOFT_DELETION:"true",
  });
  const account="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const user={id:account,email:"hold@example.invalid",email_confirmed_at:"2026-01-01T00:00:00Z"};
  const bearer="header."+Buffer.from(JSON.stringify({
    sub:account,session_id:session,aal:"aal1",amr:[{method:"password",timestamp:1700000000}],
  })).toString("base64url")+".fixture";
  let calls=[], cleanupConfirmed=false, active=true;
  const native=globalThis.fetch;
  globalThis.fetch=async(input,init)=>{
    const request=new Request(input,init);
    const path=new URL(request.url).pathname;
    if(path==="/auth/v1/user")return Response.json(user);
    if(path==="/rest/v1/rpc/identity_session_active")return Response.json(active);
    if(path==="/rest/v1/identity_global_roles")return Response.json([]);
    if(path==="/auth/v1/token"){
      const body=await request.json();
      assert.equal(body.email,user.email);
      assert.equal(body.password,"synthetic-password");
      calls.push("provider proof");
      return Response.json({user,access_token:"disposable-proof-session",refresh_token:"synthetic-refresh",expires_in:3600});
    }
    if(path==="/auth/v1/logout"){
      assert.equal(request.headers.get("authorization"),"Bearer disposable-proof-session");
      calls.push("temporary proof revoked");
      return new Response(null,{status:cleanupConfirmed?204:503});
    }
    if(path==="/rest/v1/rpc/identity_customer_pause_account"){
      assert.deepEqual(await request.json(),{p_user:account,p_session:session,p_disposition:"soft_deleted"});
      calls.push("hold");
      active=false;
      return Response.json(true);
    }
    assert.fail(path);
  };
  t.after(()=>{globalThis.fetch=native;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port;
  const headers={authorization:"Bearer "+bearer,"content-type":"application/json"};
  const post=(path,confirm)=>native(url+path,{method:"POST",headers,body:JSON.stringify({confirm,password:"synthetic-password"})});
  assert.equal((await post("/account/deactivate","DEACTIVATE")).status,404);
  assert.equal((await post("/account/soft-delete","DELETE")).status,400);
  assert.deepEqual(calls,[]);
  assert.equal((await post("/account/soft-delete","SOFT_DELETE")).status,502);
  assert.deepEqual(calls,["provider proof","temporary proof revoked"]);
  cleanupConfirmed=true;
  calls=[];
  assert.deepEqual(await (await post("/account/soft-delete","SOFT_DELETE")).json(),{state:"soft_deleted",signedOut:true});
  assert.deepEqual(calls,["provider proof","temporary proof revoked","hold"]);
  assert.equal((await native(url+"/me",{headers})).status,401);
});
