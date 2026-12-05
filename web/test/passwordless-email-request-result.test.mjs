import test from "node:test";
import assert from "node:assert/strict";
import { acceptedPasswordlessEmailReceipt, passwordlessEmailRequestFeedback } from "../src/passwordless-email-request-result.ts";

test("only a complete 202 acknowledgement is accepted", () => {
  assert.equal(acceptedPasswordlessEmailReceipt(202,{message:"Neutral acknowledgement"}),true);
  for (const [status,data] of [[202,{}],[202,{message:" "}],[200,{message:"ok"}],[500,{message:"ok"}]]) {
    assert.equal(acceptedPasswordlessEmailReceipt(status,data),false);
  }
});
test("an uncertain timeout permits code entry without claiming delivery", () => {
  const timedOut = passwordlessEmailRequestFeedback({ok:false,status:0,timedOut:true,error:"ignored"});
  assert.equal(timedOut.allowCode,true);
  assert.match(timedOut.message,/could not be confirmed/);
  assert.equal(passwordlessEmailRequestFeedback({ok:false,status:0,error:"network"}).allowCode,false);
  assert.equal(passwordlessEmailRequestFeedback({ok:false,status:403,error:"private"}).allowCode,false);
  assert.equal(passwordlessEmailRequestFeedback({ok:false,status:429,error:"private"}).allowCode,false);
  assert.equal(passwordlessEmailRequestFeedback({ok:true,data:{}}).allowCode,true);
});
