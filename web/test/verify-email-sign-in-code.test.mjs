import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { verifyEmailSignInCode } from "../src/verify-email-sign-in-code.ts";

const email = "fixture@identity.invalid";
const code = "314159";
function clientWithVerificationResponse(respond) {
  return createClient("https://identity.invalid", "synthetic-publishable-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, options) => {
      assert.equal(String(url), "https://identity.invalid/auth/v1/verify");
      assert.equal(options?.method, "POST");
      const body = JSON.parse(options.body);
      assert.equal(body.type, "email");
      assert.equal(body.email, email);
      assert.equal(body.token, code);
      return respond();
    }},
  }).auth;
}
function rejection(status, error_code) {
  return clientWithVerificationResponse(() => Response.json(
    { error_code, message: "private provider detail" }, { status },
  ));
}

test("an expired or unknown email code gets the same neutral guidance", async () => {
  const expired = await verifyEmailSignInCode(rejection(403, "otp_expired"), email, code);
  const unknown = await verifyEmailSignInCode(rejection(404, "user_not_found"), email, code);
  assert.equal(expired, unknown);
  assert.equal(expired, "Invalid or expired code. Request another email.");
});

test("verification throttling does not tell the caller to request another code", async () => {
  const message = await verifyEmailSignInCode(rejection(429, "over_request_rate_limit"), email, code);
  assert.equal(message, "Too many verification attempts. Try again later.");
});

test("a provider outage or unexpected SDK failure does not imply the code was wrong", async () => {
  const unavailable = "Verification is temporarily unavailable. Try again later.";
  assert.equal(await verifyEmailSignInCode(rejection(503, "unexpected_failure"), email, code), unavailable);
  assert.equal(await verifyEmailSignInCode(rejection(500, "unexpected_failure"), email, code), unavailable);
  const offline = { verifyOtp: async () => ({ data: { session: null, user: null }, error: { status: 0, message: "private detail" } }) };
  assert.equal(await verifyEmailSignInCode(offline, email, code), unavailable);
  assert.equal(await verifyEmailSignInCode({ verifyOtp: async () => { throw Error("private detail"); } }, email, code), unavailable);
});

test("only a successful verification with a provider session clears the form", async () => {
  const empty = clientWithVerificationResponse(() => Response.json({ user: { id: "fixture" } }));
  assert.equal(await verifyEmailSignInCode(empty, email, code), "Verification is temporarily unavailable. Try again later.");
  const session = clientWithVerificationResponse(() => Response.json({
    user: { id: "fixture" },
    access_token: "synthetic-access",
    refresh_token: "synthetic-refresh",
    expires_in: 300,
    token_type: "bearer",
  }));
  assert.equal(await verifyEmailSignInCode(session, email, " "+code+" "), null);
});

test("a malformed code is rejected before the provider is called", async () => {
  let calls = 0;
  const auth = { verifyOtp: async () => { calls += 1; return { data: {}, error: null }; } };
  assert.equal(await verifyEmailSignInCode(auth, email, "12"), "Invalid or expired code. Request another email.");
  assert.equal(await verifyEmailSignInCode(auth, email, "abcdef"), "Invalid or expired code. Request another email.");
  assert.equal(calls, 0);
});

test("a reused code does not replace the session accepted first", async () => {
  const first = { access_token: "first-session" };
  let calls = 0;
  const auth = { verifyOtp: async () => {
    calls += 1;
    if (calls === 1) return { data: { session: first }, error: null };
    return { data: { session: { access_token: "replacement" } }, error: { status: 403, code: "otp_expired", message: "private" } };
  } };
  assert.equal(await verifyEmailSignInCode(auth, email, code), null);
  assert.equal(await verifyEmailSignInCode(auth, email, code), "Invalid or expired code. Request another email.");
  assert.equal(first.access_token, "first-session");
});

test("overlapping verification for one address does not start a second provider call", async () => {
  let calls = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const auth = { verifyOtp: async () => {
    calls += 1;
    await gate;
    return { data: { session: { access_token: "held" } }, error: null };
  } };
  const first = verifyEmailSignInCode(auth, email, code);
  const second = await verifyEmailSignInCode(auth, email, code);
  assert.equal(second, "Email code verification is already in progress.");
  assert.equal(calls, 1);
  release();
  assert.equal(await first, null);
});

