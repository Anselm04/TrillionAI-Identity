import assert from "node:assert/strict";
import test from "node:test";
import { neutralRecoveryRequest } from "../src/recovery-request-receipt.ts";

test("handled, not-found and throttled public recovery requests have one neutral receipt", () => {
  for (const error of [null, {status:404}, {status:429}]) {
    assert.equal(neutralRecoveryRequest(error), true);
  }
  for (const error of [{status:400}, {status:403}, {status:500}, {status:503}, {}]) {
    assert.equal(neutralRecoveryRequest(error), false);
  }
});
