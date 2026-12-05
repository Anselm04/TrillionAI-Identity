import assert from "node:assert/strict";
import test from "node:test";
import { signupWaitlistFeedback, signupWaitlistRequest } from "../src/signup-waitlist-request.ts";

test("waitlist form sends only an exact normalized address with explicit contact intent", () => {
  assert.deepEqual(signupWaitlistRequest(" Person@Example.Test ",true),{
    email:"person@example.test",request_invite_contact:true,
  });
  assert.equal(signupWaitlistRequest("person@example.test",false),null);
  for (const invalid of ["name","two words@example.test","one@two@example.test","māori@example.test","a".repeat(255)+"@example.test"]) {
    assert.equal(signupWaitlistRequest(invalid,true),null);
  }
});

test("waitlist UI does not expose backend data or claim approval", () => {
  const result=signupWaitlistFeedback({ok:true,data:{account:"untrusted"}});
  assert.equal(result.clear,true);
  assert.equal(result.message,"If eligible, your waitlist request may be reviewed.");
  assert.deepEqual(signupWaitlistFeedback({ok:false,status:429,error:"raw"}),{
    clear:false,message:"Too many requests. Try again later.",
  });
  assert.deepEqual(signupWaitlistFeedback({ok:false,status:0,timedOut:true,error:"raw"}),{
    clear:false,message:"We couldn’t confirm your request. It wasn’t retried.",
  });
  assert.equal(signupWaitlistFeedback({ok:false,status:503,error:"raw"}).message,
    "Waitlist requests are unavailable. Try again later.");
});
