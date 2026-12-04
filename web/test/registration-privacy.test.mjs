import assert from "node:assert/strict";
import test from "node:test";
import { registrationFeedback } from "../src/identity-auth-client.ts";

test("signup feedback stays neutral for a confirmed duplicate and never exposes upstream account details", () => {
  assert.equal(registrationFeedback(null), "accepted");
  assert.equal(registrationFeedback({code:"user_already_exists", status:422,message:"fixture provider detail"}), "accepted");
  assert.equal(registrationFeedback({code:"over_email_send_rate_limit", status:429}), "accepted");
  assert.equal(registrationFeedback({code:"over_request_rate_limit", status:429}), "wait");
  assert.equal(registrationFeedback({code:"weak_password", status:422, message:"fixture provider detail"}), "password");
  assert.equal(registrationFeedback({code:"unexpected_failure", status:503, message:"fixture provider detail"}), "unavailable");
});
