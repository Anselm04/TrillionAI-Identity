import assert from "node:assert/strict";
import test from "node:test";
import { confirmedAccountMutation, confirmedSubscriptionAccess } from "../src/account-mutation-receipt.ts";
import { readIdentityApiResponse } from "../src/api-deadline.ts";

test("HTTP success with missing or malformed JSON is not an account mutation receipt", async t => {
  for (const wire of ["unparseable", "{}", "[]", "null", '"true"']) {
    const fetch = t.mock.method(globalThis, "fetch", async () => new Response(wire, { status: 200 }));
    const { response, data } = await readIdentityApiResponse(new URL("https://identity.example.invalid/account"), { method: "DELETE" });
    assert.equal(response.ok, true);
    assert.equal(fetch.mock.callCount(), 1);
    for (const kind of ["password", "delete", "recovery"]) assert.equal(confirmedAccountMutation(kind, data), false);
    assert.equal(confirmedSubscriptionAccess(data), null);
    fetch.mock.restore();
  }
});

test("password change requires both update and provider session invalidation", () => {
  for (const data of [{ updated: true }, { signedOut: true }, { updated: true, signedOut: false }, { updated: "true", signedOut: true }]) {
    assert.equal(confirmedAccountMutation("password", data), false);
  }
  assert.equal(confirmedAccountMutation("password", { updated: true, signedOut: true }), true);
});

test("deletion and lost-factor intake require their distinct boolean receipts", () => {
  assert.equal(confirmedAccountMutation("delete", { deleted: "true" }), false);
  assert.equal(confirmedAccountMutation("delete", { requested: true }), false);
  assert.equal(confirmedAccountMutation("delete", { deleted: true }), true);
  assert.equal(confirmedAccountMutation("recovery", { deleted: true }), false);
  assert.equal(confirmedAccountMutation("recovery", { requested: false }), false);
  assert.equal(confirmedAccountMutation("recovery", { requested: true }), true);
});

test("subscription cancellation requires the success flag and typed access date", () => {
  for (const data of [{ cancelled: false, accessUntil: null }, { accessUntil: null }, { cancelled: true }, { cancelled: true, accessUntil: "unknown" }, { cancelled: true, accessUntil: 0 }]) {
    assert.equal(confirmedSubscriptionAccess(data), null);
  }
  assert.deepEqual(confirmedSubscriptionAccess({ cancelled: true, accessUntil: null }), { accessUntil: null });
  assert.deepEqual(confirmedSubscriptionAccess({ cancelled: true, accessUntil: "2026-12-20T00:00:00.000Z" }), { accessUntil: "2026-12-20T00:00:00.000Z" });
});
