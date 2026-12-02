import assert from "node:assert/strict";
import test from "node:test";
import { readRecoveryCallback } from "../src/recovery-callback.ts";

test("recovery tokens are scoped to the exact route and removed from navigation", () => {
  const callback = path => readRecoveryCallback(new URL(path, "https://identity.example"));
  assert.deepEqual(callback("/reset/assisted#token_hash=pkce_abc123&type=signup&next=//elsewhere.example"), {
    token: "pkce_abc123", cleanPath: "/reset/assisted",
  });
  assert.deepEqual(callback("/reset/assisted#token_hash=a&token_hash=b"), { token: null, cleanPath: "/reset/assisted" });
  assert.deepEqual(callback("/reset/assisted#token_hash=%20"), { token: null, cleanPath: "/reset/assisted" });
  assert.equal(callback("/verified#token_hash=abc123"), null);
  assert.equal(callback("/reset/assisted?token_hash=abc123"), null);
  assert.equal(callback("/reset/assisted?code=existing-pkce-flow"), null);
});
