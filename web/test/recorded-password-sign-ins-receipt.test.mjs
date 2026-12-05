import assert from "node:assert/strict";
import test from "node:test";
import { confirmedRecordedPasswordSignIns } from "../src/recorded-password-sign-ins-receipt.ts";

const entry = { signed_in_at: "2026-12-05T12:34:56Z" };
const projection = entries => ({ source: "identity_api_password", days: 30, entries });

test("only final 200 confirms empty or populated recorded sign-ins", () => {
  assert.deepEqual(confirmedRecordedPasswordSignIns(200, projection([])), []);
  assert.deepEqual(confirmedRecordedPasswordSignIns(200, projection([entry])), [entry.signed_in_at]);
  for (const status of [undefined, 202, 204, 206, 503]) {
    assert.equal(confirmedRecordedPasswordSignIns(status, projection([])), null);
    assert.equal(confirmedRecordedPasswordSignIns(status, projection([entry])), null);
  }
});

test("unknown metadata or an invalid row withholds the entire projection", () => {
  for (const value of [
    { ...projection([]), error: "unavailable" }, projection([entry, null]),
    projection([{ ...entry, user_id: "fixture-only" }]), projection([{ signed_in_at: "invalid" }]),
    projection(new Array(26).fill(entry)), { ...projection([]), days: 90 },
  ]) assert.equal(confirmedRecordedPasswordSignIns(200, value), null);
});
