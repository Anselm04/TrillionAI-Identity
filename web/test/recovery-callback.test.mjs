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

test("only an exact, unambiguous denied standard recovery gets the unavailable-link view", () => {
  const callback = path => readRecoveryCallback(new URL(path, "https://identity.example"));
  const denied = { token: null, cleanPath: "/reset" };
  assert.deepEqual(callback("/reset#error=access_denied&error_code=otp_expired"), denied);
  assert.deepEqual(callback("/reset?error_code=otp_expired&error_description=provider-detail"), denied);
  assert.deepEqual(callback("/reset?error_code=otp_expired#error_code=otp_expired&sb="), denied);
  for (const path of [
    "/reset",
    "/reset#token_hash=abc123",
    "/reset?code=valid-callback",
    "/reset?code=valid-callback#error_code=otp_expired",
    "/reset?error_code=otp_expired#access_token=example",
    "/reset?error_code=otp_expired#error_code=other_error",
    "/reset?error_code=otp_expired&error_code=otp_expired",
    "/reset#other_code=otp_expired",
    "/verified#error_code=otp_expired",
    "/reset/assisted#error_code=otp_expired",
  ]) assert.equal(callback(path), null, path);
});
