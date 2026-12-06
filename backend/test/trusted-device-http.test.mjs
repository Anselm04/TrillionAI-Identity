import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { register } from "tsx/esm/api";
import test from "node:test";

test("trusted-device enrollment verifies the signed account/session challenge and refuses a replay", async t=>{
  Object.assign(process.env,{
    NODE_ENV:"test",APP_URL:"https://identity.invalid",SUPABASE_URL:"https://auth.invalid",
    SUPABASE_PUBLISHABLE_KEY:"offline-public-key",SUPABASE_SERVICE_ROLE_KEY:"offline-service-role-key",
    IDENTITY_RATE_MODE:"local",IDENTITY_TRUSTED_DEVICE_LIFETIME:"3600",
  });
  const account="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const session="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const challenge="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const device="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const fixture=generateKeyPairSync("ed25519");
  const publicKey=fixture.publicKey.export({format:"jwk"}).x;
  const token="header."+Buffer.from(JSON.stringify({sub:account,session_id:session,aal:"aal2",
    amr:[{method:"mfa/totp",timestamp:Math.floor(Date.now()/1000)}]})).toString("base64url")+".fixture";
  let completed=0;
  const native=globalThis.fetch;
  globalThis.fetch=async(input,init)=>{
    const request=new Request(input,init);
    const path=new URL(request.url).pathname;
    if(path==="/auth/v1/user")return Response.json({
      id:account,email:"test@example.invalid",email_confirmed_at:"2026-12-01T12:00:00Z",
      factors:[{factor_type:"totp",status:"verified",id:device}],
    });
    if(path==="/rest/v1/identity_global_roles")return Response.json([]);
    if(path==="/rest/v1/rpc/identity_session_active")return Response.json(true);
    const body=await request.json();
    assert.equal(body.p_user,account);
    assert.equal(body.p_session,session);
    if(path==="/rest/v1/rpc/identity_request_trusted_device"){
      assert.equal(body.p_key,publicKey);
      assert.equal(body.p_device,null);
      return Response.json(challenge);
    }
    assert.equal(body.p_challenge,challenge);
    if(path==="/rest/v1/rpc/identity_read_trusted_device_challenge"){
      return Response.json(completed?null:{public_key:publicKey,device_id:null});
    }
    assert.equal(path,"/rest/v1/rpc/identity_complete_trusted_device");
    assert.equal(body.p_lifetime_seconds,3600);
    completed++;
    return Response.json(device);
  };
  t.after(()=>{globalThis.fetch=native;});
  register();
  const {app}=await import("../src/server.ts");
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port+"/account/trusted-devices";
  const post=(path,data)=>native(base+path,{method:"POST",
    headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(data)});
  const issued=await (await post("/challenge",{public_key:publicKey})).json();
  assert.equal(issued.challenge_id,challenge);
  const signed=text=>sign(null,Buffer.from(text),fixture.privateKey).toString("base64url");
  assert.equal((await post("/verify",{challenge_id:challenge,signature:signed(issued.message+"\nchanged")})).status,401);
  assert.equal(completed,0);
  const proof={challenge_id:challenge,signature:signed(issued.message)};
  assert.deepEqual(await (await post("/verify",proof)).json(),{device_id:device});
  assert.equal((await post("/verify",proof)).status,401);
  assert.equal(completed,1);
});
