import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

test("suspension uses fresh owner authorization and confirms only an exact safe result", async t => {
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://product.invalid",SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",
    IDENTITY_RATE_MODE:"local",IDENTITY_OWNER_CUSTOMER_SUSPENSION:"true",
  });
  const actor="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const subject="cccccccc-cccc-4ccc-8ccc-cccccccccccc", hold="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const now=Math.floor(Date.now()/1000);
  const token=(stamp)=>"header."+Buffer.from(JSON.stringify({sub:actor,session_id:session,aal:"aal2",
    amr:[{method:"totp",timestamp:stamp}]})).toString("base64url")+".fixture";
  const fetch=globalThis.fetch;
  const calls=[];
  let role="owner", result=null;
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://provider.invalid");
    switch(url.pathname){
      case "/auth/v1/user": return Response.json({id:actor,email:"owner@example.test",
        email_confirmed_at:"2026-12-05T09:00:00Z",factors:[{id:"fixture-totp",factor_type:"totp",status:"verified"}]});
      case "/rest/v1/rpc/identity_session_active": return Response.json(true);
      case "/rest/v1/identity_global_roles": return Response.json(role===null?[]:[{role}]);
      case "/rest/v1/rpc/identity_owner_customer_suspension":
        calls.push(JSON.parse(init.body));return Response.json(result);
      default: assert.fail("Unexpected fixture request");
    }
  };
  t.after(()=>{globalThis.fetch=fetch;});
  register();
  const {app}=await import("../src/server.ts");
  const http=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>http.close(resolve)));
  await once(http,"listening");
  const invoke=(body,stamp=now,id=subject)=>fetch(`http://127.0.0.1:${http.address().port}/owner/customers/${id}/suspension`,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+token(stamp),"Content-Type":"application/json"},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const suspend={action:"suspend",confirmation:"SUSPEND_CUSTOMER"};
  const restore={action:"restore",confirmation:"RESTORE_CUSTOMER",suspension_id:hold};
  role="admin";assert.equal((await invoke(suspend)).status,403);
  role=null;assert.equal((await invoke()).status,403);
  role="owner";assert.equal((await invoke(suspend,now-901)).status,401);
  assert.equal((await invoke({...suspend,confirmation:"RESTORE_CUSTOMER"})).status,400);
  assert.equal((await invoke({...restore,suspension_id:"invalid"})).status,400);
  assert.equal((await invoke({...suspend,p_actor:actor})).status,400);
  assert.equal((await invoke(undefined,now,"bad")).status,400);
  assert.equal(calls.length,0);
  assert.equal((await invoke()).status,404);
  assert.equal((await invoke(restore)).status,409);
  result={state:"suspended",suspension_id:hold};
  const changed=await invoke(suspend);
  assert.equal(changed.status,200);
  assert.equal(changed.headers.get("cache-control"),"no-store");
  assert.deepEqual(await changed.json(),result);
  assert.deepEqual(calls.at(-1),{p_actor:actor,p_session:session,p_customer:subject,p_action:"suspend",p_suspension_id:null});
  assert.equal((await invoke(restore)).status,503);
  result={state:"restored"};
  const restored=await invoke(restore);
  assert.equal(restored.status,200);
  assert.deepEqual(await restored.json(),result);
  assert.deepEqual(calls.at(-1),{p_actor:actor,p_session:session,p_customer:subject,p_action:"restore",p_suspension_id:hold});
  result={state:"suspended",suspension_id:hold,email:"not-permitted@example.test"};
  assert.equal((await invoke()).status,503);
});
