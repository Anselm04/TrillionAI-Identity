import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { register } from "tsx/esm/api";
import { accountRateKey } from "../src/shared-rate.ts";

test("waitlist intake is explicit, rate-limited, neutral and does not send email", async t => {
  const secret="synthetic-rate-limit-fixture-key-01";
  const address="request@example.test";
  Object.assign(process.env,{
    NODE_ENV:"test", APP_URL:"https://product.invalid", SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"fixture-public", SUPABASE_SERVICE_ROLE_KEY:"fixture-service",
    IDENTITY_RATE_MODE:"shared", IDENTITY_RATE_SECRET:secret, IDENTITY_SIGNUP_WAITLIST:"true",
  });
  const upstream = globalThis.fetch;
  const writes = [];
  const keys = [];
  let limited = false;
  let failIntake = false;
  const addressKey = accountRateKey(secret,"signup-waitlist",address);
  assert.notEqual(addressKey,accountRateKey(secret,"email-delivery",address));
  globalThis.fetch=async (input, init={})=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://provider.invalid");
    const body=JSON.parse(init.body);
    switch(url.pathname) {
      case "/rest/v1/rpc/identity_rate_hit":
      case "/rest/v1/rpc/identity_rate_rolling_hit": {
        assert.match(body.p_key,/^[0-9a-f]{64}$/);
        keys.push(body.p_key);
        const denied=limited && body.p_key===addressKey;
        return Response.json({allowed:!denied,remaining:denied?0:18,reset_epoch:Math.floor(Date.now()/1000)+60});
      }
      case "/rest/v1/rpc/identity_request_signup_waitlist":
        writes.push(body);
        return failIntake ? Response.json({code:"fixture_error"},{status:500}) : new Response(null,{status:204});
      default:
        assert.fail("Unexpected upstream request");
    }
  };
  t.after(()=>{globalThis.fetch=upstream;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const send=(body)=>upstream("http://127.0.0.1:"+server.address().port+"/auth/waitlist",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
  });
  assert.equal((await send({email:address})).status,400);
  assert.equal((await send({email:address,request_invite_contact:true,role:"customer"})).status,400);
  assert.equal(writes.length,0);
  const success=await send({email:" Request@Example.Test ",request_invite_contact:true});
  assert.equal(success.status,202);
  const neutral=await success.json();
  assert.deepEqual(writes,[{p_email:address}]);
  assert.ok(keys.includes(addressKey));
  limited=true;
  const limitedResponse=await send({email:address,request_invite_contact:true});
  assert.equal(limitedResponse.status,202);
  assert.deepEqual(await limitedResponse.json(),neutral);
  assert.equal(writes.length,1);
  limited=false;
  failIntake=true;
  const failure=await send({email:address,request_invite_contact:true});
  assert.equal(failure.status,503);
  assert.deepEqual(await failure.json(),{error:"waitlist_unavailable"});
});
