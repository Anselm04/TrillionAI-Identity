import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { recoveryMailTransport } from "../src/recovery-mail-transport.ts";

const provider="https://auth.example.invalid/project";
const callback="https://client.example.invalid/reset";

test("real SDK password recovery and resend stop on the transport deadline without retry",async()=>{
  const requests=[];
  const fetcher=recoveryMailTransport(provider,async(input,init)=>{
    const url=new URL(String(input));
    requests.push(url.pathname);
    assert.equal(init.redirect,"error");
    assert.equal(init.cache,"no-store");
    assert.equal(url.searchParams.get("redirect_to"),callback);
    await new Promise((_,reject)=>{
      const fallback=setTimeout(()=>reject(new Error("fixture not aborted")),1000);
      init.signal.addEventListener("abort",()=>{
        clearTimeout(fallback);
        assert.equal(init.signal.reason.name,"TimeoutError");
        reject(init.signal.reason);
      },{once:true});
    });
  },35);
  const sdk=createClient(provider,"fixture-key",{
    global:{fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  });
  const recovery=await sdk.auth.resetPasswordForEmail("synthetic@identity.invalid",{redirectTo:callback});
  const resend=await sdk.auth.resend({type:"signup",email:"synthetic@identity.invalid",options:{emailRedirectTo:callback}});
  assert.ok(recovery.error);
  assert.ok(resend.error);
  assert.deepEqual(requests,["/project/auth/v1/recover","/project/auth/v1/resend"]);
});

test("only exact provider POST endpoints are affected and caller cancellation is preserved",async()=>{
  const observed=[];
  const fetcher=recoveryMailTransport(provider,async(input,init)=>{
    observed.push(init);
    return new Response(null,{status:204});
  });
  for(const [target,method] of [
    [provider+"/auth/v1/recover","GET"],
    [provider+"/auth/v1/verify","POST"],
    ["https://other.example.invalid/project/auth/v1/recover","POST"],
    ["https://auth.example.invalid/auth/v1/recover","POST"],
  ]){
    const init={method};
    await fetcher(target,init);
    assert.equal(observed.at(-1),init);
  }
  const controller=new AbortController();
  await fetcher(new Request(provider+"/auth/v1/resend",{method:"POST",signal:controller.signal}));
  assert.equal(observed.at(-1).signal.aborted,false);
  controller.abort();
  assert.equal(observed.at(-1).signal.aborted,true);
});
