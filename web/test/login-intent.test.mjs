import assert from "node:assert/strict";
import test from "node:test";
import { createLoginIntentGate } from "../src/login-intent.ts";

test("passkey, password and email-code actions share a slot; abort does not release an in-flight operation", () => {
  const gate = createLoginIntentGate();
  const passkey = gate.begin("passkey");
  assert.ok(passkey);
  assert.equal(gate.begin("password"), null);
  assert.equal(gate.begin("email-code"), null);
  assert.equal(gate.begin("signup"), null);
  gate.cancelPasskey();
  assert.equal(passkey.abort.signal.aborted, true);
  assert.equal(gate.begin("password"), null);
  assert.equal(gate.finish(passkey), true);
  const password = gate.begin("password");
  assert.ok(password);
  assert.equal(gate.finish(passkey), false);
  gate.cancelPasskey();
  assert.equal(password.abort.signal.aborted, false);
  assert.equal(gate.begin("email-code"), null);
  assert.equal(gate.begin("signup"), null);
  assert.equal(gate.finish(password), true);
  assert.ok(gate.begin("email-code"));
});
