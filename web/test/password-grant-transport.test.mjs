import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { passwordGrantTransport } from "../src/password-grant-transport.ts";
import { emailLinkTransport } from "../src/email-link-transport.ts";
import { passwordSignInMessage } from "../src/identity-auth-client.ts";

const provider = "https://auth.example.invalid/gateway";
const grant = provider + "/auth/v1/token?grant_type=password";

test("the real browser SDK sends one bounded password grant and reports availability, not bad credentials", async () => {
  let calls = 0;
  let deadlineAborted = false;
  const transport = passwordGrantTransport(provider, async (input, init) => {
    calls++;
    assert.equal(String(input), grant);
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    await new Promise((_, reject) => {
      const fallback = setTimeout(() => reject(new Error("fixture deadline not enforced")), 1000);
      init.signal.addEventListener("abort", () => {
        clearTimeout(fallback);
        deadlineAborted = init.signal.reason?.name === "TimeoutError";
        reject(init.signal.reason);
      }, {once:true});
    });
  }, 40);
  // Use the same composition as the reference app, with email-link delivery enabled.
  const sdk = createClient(provider,"fixture-browser-key",{
    global:{fetch:emailLinkTransport({providerUrl:provider,apiUrl:"https://api.example.invalid",
      callbackUrl:"https://app.example.invalid/sign-in/link",transport})},
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  });
  const {data,error}=await sdk.auth.signInWithPassword({email:"test@example.invalid",password:"disposable-password"});
  assert.equal(calls,1);
  assert.equal(deadlineAborted,true);
  assert.equal(data.session,null);
  assert.equal(passwordSignInMessage(error),"Sign-in is temporarily unavailable. Try again later.");
});

test("the deadline is confined to the exact provider POST grant and preserves existing cancellation", async () => {
  const requests=[];
  const client = passwordGrantTransport(provider, (input,init) => {
    requests.push([input,init]);
    return Promise.resolve(new Response(null,{status:204}));
  });
  const notGrants = [
    [grant,{method:"GET"}],
    [provider+"/auth/v1/token?grant_type=refresh_token",{method:"POST"}],
    [provider+"/auth/v1/otp",{method:"POST"}],
    [grant+"&grant_type=password",{method:"POST"}],
    [grant.replace("auth.example","another.example"),{method:"POST"}],
  ];
  for (const [input,init] of notGrants) await client(input,init);
  for (const [i,[input,init]] of notGrants.entries()) {
    assert.equal(requests[i][0],input);
    assert.equal(requests[i][1],init);
  }
  const controller=new AbortController();
  const original=new Request(grant,{method:"POST",signal:controller.signal});
  await client(original);
  const [,init]=requests.at(-1);
  assert.equal(init.signal.aborted,false);
  controller.abort();
  assert.equal(init.signal.aborted,true);
});
