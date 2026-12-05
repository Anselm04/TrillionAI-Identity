import assert from "node:assert/strict";
import test from "node:test";
import { waitlistDecisionRequest, verifiedWaitlistDecision } from "../src/owner-waitlist-decision.ts";
const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

test("decision serialization uses the selected opaque ID and exact confirmation", () => {
  assert.deepEqual(waitlistDecisionRequest(id,"approve"),{
    path:`/owner/signup-waitlist/${id}/decision`,
    body:{decision:"approve",confirmation:"APPROVE_24_HOURS"},
  });
  assert.deepEqual(waitlistDecisionRequest(id,"decline")?.body,{decision:"decline",confirmation:"DECLINE"});
  assert.equal(waitlistDecisionRequest("../other","approve"),null);
  assert.equal(waitlistDecisionRequest(id,"anything"),null);
});

test("an acknowledgement must match the explicit action without additional fields", () => {
  assert.equal(verifiedWaitlistDecision({decision:"approved"},"approve"),true);
  assert.equal(verifiedWaitlistDecision({decision:"declined"},"decline"),true);
  assert.equal(verifiedWaitlistDecision({decision:"declined"},"approve"),false);
  assert.equal(verifiedWaitlistDecision({decision:"approved",email:"private@example.test"},"approve"),false);
  assert.equal(verifiedWaitlistDecision(null,"approve"),false);
});
