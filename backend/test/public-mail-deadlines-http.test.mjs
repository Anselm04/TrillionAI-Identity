import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("public registration and verification resend cancel stalled provider requests without retry", async t => {
  Object.assign(process.env, {
    NODE_ENV: "test", APP_URL: "https://identity.invalid", SUPABASE_URL: "https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY: "offline-public-key", SUPABASE_SERVICE_ROLE_KEY: "offline-service-role-key",
    IDENTITY_RATE_MODE: "local",
  });
  const loopback=globalThis.fetch;
  const calls=[], cancelled=[];
  globalThis.fetch=async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.origin,"https://provider.invalid");
    assert.ok(["/auth/v1/signup","/auth/v1/resend"].includes(url.pathname));
    calls.push(url.pathname);
    assert.equal(init?.redirect,"error");
    assert.ok(init?.signal instanceof AbortSignal);
    return new Promise((_,reject)=>{
      const fail=setTimeout(()=>reject(new Error("fixture deadline guard")),10_000);
      init.signal.addEventListener("abort",()=>{
        clearTimeout(fail);
        if(init.signal.reason?.name==="TimeoutError")cancelled.push(url.pathname);
        reject(init.signal.reason);
      },{once:true});
    });
  };
  t.after(()=>{globalThis.fetch=loopback;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port;
  const post=(path,extra={})=>loopback(base+path,{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({email:"synthetic@example.invalid",...extra}),
  });
  const [signup,resend]=await Promise.all([
    post("/auth/register",{password:"synthetic-test-password"}),
    post("/auth/resend"),
  ]);
  assert.equal(signup.status,503);
  assert.deepEqual(await signup.json(),{error:"registration_unavailable"});
  assert.equal(resend.status,503);
  assert.deepEqual(await resend.json(),{error:"verification_delivery_unavailable"});
  assert.deepEqual(calls.sort(),["/auth/v1/resend","/auth/v1/signup"]);
  assert.deepEqual(cancelled.sort(),calls);
});
