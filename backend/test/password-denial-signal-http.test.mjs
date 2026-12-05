import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { register } from "tsx/esm/api";
import test from "node:test";

test("the optional signal reports only a repeated provider denial, not customer details", async t => {
  const secret="offline-signal-secret-long-enough-for-tests";
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://identity.invalid",SUPABASE_URL:"https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"shared",IDENTITY_RATE_SECRET:secret,IDENTITY_LOGIN_DENIAL_SIGNAL:"true",
  });
  const expectedDigest=createHmac("sha256",secret)
    .update(JSON.stringify(["identity:password-denial-signal:v1","127.0.0.1"])).digest("hex");
  const realFetch=globalThis.fetch, realWarn=console.warn;
  let resultCode="invalid_credentials", resultStatus=400, observations=0;
  let signalStoreUnavailable=false;
  const signals=[];
  console.warn=(...args)=>args[0]?.includes("identity.repeated_password_denials")
    ? signals.push(args) : realWarn(...args);
  globalThis.fetch=async(input, init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.origin,"https://auth.invalid");
    if(url.pathname==="/auth/v1/token"){
      return Response.json({error_code:resultCode,msg:"synthetic provider detail"},{status:resultStatus});
    }
    assert.match(url.pathname,/^\/rest\/v1\/rpc\/identity_rate_(?:rolling_)?hit$/);
    const {p_key:key}=JSON.parse(init.body);
    assert.match(key,/^[0-9a-f]{64}$/);
    let remaining=19;
    if(key===expectedDigest){
      assert.equal(url.pathname,"/rest/v1/rpc/identity_rate_rolling_hit");
      assert.ok(init.signal instanceof AbortSignal);
      observations++;
      if(signalStoreUnavailable)return Response.json({message:"synthetic outage"},{status:503});
      remaining=20-observations;
    }
    return Response.json({allowed:true,remaining,reset_epoch:Math.floor(Date.now()/1000)+60});
  };
  t.after(()=>{globalThis.fetch=realFetch;console.warn=realWarn;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const login=async ()=>{
    const response=await realFetch("http://127.0.0.1:"+server.address().port+"/auth/login",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({email:"synthetic@example.invalid",password:"synthetic-test-password"}),
    });
    return {status:response.status,body:await response.json()};
  };
  const denial={status:401,body:{error:"invalid_credentials"}};
  const awaitObserved=async expected=>{
    for(let i=0;i<80&&observations<expected;i++)await delay(10);
    assert.equal(observations,expected);
  };
  resultCode="captcha_failed";
  assert.deepEqual(await login(),denial);
  resultStatus=503;
  assert.deepEqual(await login(),{status:503,body:{error:"authentication_unavailable"}});
  assert.equal(observations,0);
  resultCode="invalid_credentials";
  resultStatus=400;
  for(let n=1;n<=6;n++){
    assert.deepEqual(await login(),denial);
    await awaitObserved(n);
  }
  for(let i=0;i<80&&!signals.length;i++)await delay(10);
  assert.deepEqual(signals,[[JSON.stringify({event:"identity.repeated_password_denials"})]]);
  signalStoreUnavailable=true;
  assert.deepEqual(await login(),denial);
  await awaitObserved(7);
  assert.equal(signals.length,1);
});
