import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";

test("waitlist review is owner-only, page-bounded, and fail-closed", async t => {
  Object.assign(process.env, {
    NODE_ENV:"test", APP_URL:"https://product.invalid", SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"fixture-public", SUPABASE_SERVICE_ROLE_KEY:"fixture-service",
    IDENTITY_RATE_MODE:"local", IDENTITY_OWNER_SIGNUP_WAITLIST_REVIEW:"true",
  });
  const actor="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const requestId="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const time="2026-12-05T08:30:00+00:00";
  const entry={request_id:requestId,email:"request@example.test",requested_at:time,expires_at:"2026-12-06T08:30:00+00:00"};
  const token=(timestamp)=>"header."+Buffer.from(JSON.stringify({
    sub:actor,session_id:session,aal:"aal2",amr:[{method:"totp",timestamp}],
  })).toString("base64url")+".fixture";
  const now=Math.floor(Date.now()/1000);
  const original=globalThis.fetch;
  let role="owner", malformed=false;
  const calls=[];
  globalThis.fetch=async(input,init={})=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://provider.invalid");
    switch(url.pathname) {
      case "/auth/v1/user":
        return Response.json({id:actor,email:"owner@example.test",email_confirmed_at:time,
          factors:[{id:"fixture-totp",factor_type:"totp",status:"verified"}]});
      case "/rest/v1/rpc/identity_session_active":
        return Response.json(true);
      case "/rest/v1/identity_global_roles":
        return Response.json([{role}]);
      case "/rest/v1/rpc/identity_owner_signup_waitlist_page":
        calls.push(JSON.parse(init.body));
        return Response.json(malformed?[{...entry,extra:"not authorized"}]:[entry]);
      default:
        assert.fail("Unexpected fixture provider path");
    }
  };
  t.after(()=>{globalThis.fetch=original;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const page=(query="",timestamp=now)=>original(
    "http://127.0.0.1:"+server.address().port+"/owner/signup-waitlist"+query,
    {headers:{Authorization:"Bearer "+token(timestamp)}},
  );
  role="admin";
  assert.equal((await page()).status,403);
  role="owner";
  assert.equal((await page("",now-901)).status,401);
  assert.equal((await page("?after_id="+requestId)).status,400);
  assert.equal((await page("?limit=26")).status,400);
  assert.equal(calls.length,0);
  const first=await page("?limit=1");
  assert.equal(first.status,200);
  assert.equal(first.headers.get("cache-control"),"no-store");
  assert.deepEqual(await first.json(),{requests:[entry],next:{after_id:requestId,after_time:time}});
  assert.deepEqual(calls[0],{p_actor:actor,p_session:session,p_limit:1,p_after_time:null,p_after_id:null});
  const query="?after_time="+encodeURIComponent(time)+"&after_id="+requestId;
  assert.equal((await page(query)).status,200);
  assert.deepEqual(calls[1],{p_actor:actor,p_session:session,p_limit:20,p_after_time:time,p_after_id:requestId});
  malformed=true;
  assert.equal((await page()).status,503);
});
