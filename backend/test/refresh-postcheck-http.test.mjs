import assert from "node:assert/strict";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("refresh withholds rotated credentials when either read-only check is unavailable", async t => {
  Object.assign(process.env, {
    NODE_ENV:"test", APP_URL:"https://app.invalid", SUPABASE_URL:"https://provider.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key", SUPABASE_SERVICE_ROLE_KEY:"offline-service-key",
    IDENTITY_RATE_MODE:"local",
  });
  const base="https://provider.invalid";
  const user={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email:"fixture@example.invalid", email_confirmed_at:"2026-01-01T00:00:00Z"};
  const sessionId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const token="header."+Buffer.from(JSON.stringify({sub:user.id,session_id:sessionId,aud:"authenticated"})).toString("base64url")+".signature";
  const loopback=globalThis.fetch;
  let mode="allow", rotations=0, verifications=0, reads=0;
  let providerDeadline, databaseDeadline, deadlineObserved=false;
  globalThis.fetch=async (input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.origin,base);
    if(url.pathname==="/auth/v1/token") {
      assert.equal(url.searchParams.get("grant_type"),"refresh_token");
      assert.equal(init.redirect,"error");
      assert.ok(init.signal instanceof AbortSignal);
      rotations++;
      if (mode==="rotation-timeout") return Response.json({message:"private provider timeout"},{status:408});
      if (mode==="rotation-throttled") return Response.json({message:"private provider rate limit"},{status:429});
      return Response.json({access_token:token,refresh_token:"rotated-fixture",expires_in:300, token_type:"bearer",user});
    }
    if(url.pathname==="/auth/v1/user") {
      verifications++;
      providerDeadline=init?.signal;
      assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+token);
      if(mode==="provider-network")throw new TypeError("synthetic provider read interruption");
      return Response.json(user);
    }
    assert.equal(url.pathname,"/rest/v1/rpc/identity_session_active");
    reads++;
    databaseDeadline=init?.signal;
    assert.deepEqual(JSON.parse(init.body),{p_user:user.id,p_session:sessionId});
    if(mode==="database-stall") {
      return new Promise((_,reject)=>{
        const fallback=setTimeout(()=>reject(new Error("fixture deadline guard")),6000);
        init?.signal?.addEventListener("abort",()=>{
          clearTimeout(fallback);
          deadlineObserved=init.signal.reason?.name==="TimeoutError";
          reject(init.signal.reason);
        },{once:true});
      });
    }
    return Response.json(mode!=="revoked");
  };
  t.after(()=>{globalThis.fetch=loopback;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const refresh=()=>loopback("http://127.0.0.1:"+server.address().port+"/auth/refresh",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({refresh_token:"original-fixture-token-synthetic"}),
  });
  const response=await refresh();
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.access_token,token);
  assert.equal(payload.refresh_token,"rotated-fixture");
  assert.ok(providerDeadline instanceof AbortSignal);
  assert.ok(databaseDeadline instanceof AbortSignal);

  mode="provider-network";
  const providerFailure=await refresh();
  assert.equal(providerFailure.status,503);
  assert.deepEqual(await providerFailure.json(),{error:"authentication_unavailable"});
  assert.equal(reads,1,"no inventory lookup after failed provider verification");

  mode="database-stall";
  const databaseFailure=await refresh();
  assert.equal(databaseFailure.status,503);
  assert.deepEqual(await databaseFailure.json(),{error:"session_validation_unavailable"});
  assert.equal(deadlineObserved,true,"the verification database read was cancelled");

  mode="revoked";
  const revoked=await refresh();
  assert.equal(revoked.status,401);
  assert.deepEqual(await revoked.json(),{error:"session_revoked"});
  assert.equal(rotations,4,"a failed postcheck does not repeat rotation");
  assert.equal(verifications,4);
  assert.equal(reads,3);

  mode="rotation-timeout";
  const timedOut=await refresh();
  assert.equal(timedOut.status,503);
  assert.deepEqual(await timedOut.json(),{error:"authentication_unavailable"});
  assert.equal(rotations,5,"the pinned SDK does not repeat a timeout-status rotation");
  assert.equal(verifications,4,"no postcheck runs without successful rotation");
  assert.equal(reads,3);

  mode="rotation-throttled";
  const throttled=await refresh();
  assert.equal(throttled.status,429);
  assert.deepEqual(await throttled.json(),{error:"too_many_requests"});
  assert.equal(rotations,6);
  assert.equal(verifications,4);
  assert.equal(reads,3);
});
