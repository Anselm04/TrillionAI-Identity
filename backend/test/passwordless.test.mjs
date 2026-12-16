import test from "node:test";
import assert from "node:assert/strict";
import { boundedAuthProviderFetch } from "../src/auth-provider-fetch.ts";
import { passwordlessRegistrationClaimsRejected, passwordlessRegistrationOptions, passwordlessRequestOptions, verificationResendIsNeutral } from "../src/passwordless.ts";

test("passwordless initiation never auto-registers an unknown email", () => {
  assert.deepEqual(passwordlessRequestOptions("https://identity.example/verified"), {
    shouldCreateUser: false,
    emailRedirectTo: "https://identity.example/verified",
  });
  assert.deepEqual(passwordlessRegistrationOptions("https://identity.example/verified"), {
    shouldCreateUser: true,
    emailRedirectTo: "https://identity.example/verified",
  });
  assert.equal(passwordlessRegistrationClaimsRejected({ email: "person@example.test", role: "owner" }), true);
  assert.equal(passwordlessRegistrationClaimsRejected({ email: "person@example.test" }), false);
});
test("passwordless callbacks reject unsafe redirects and credential-bearing URLs", () => {
  for (const url of [
    "http://identity.example/verified",
    "https://user:secret@identity.example/verified",
    "https://identity.example/verified#token",
    "https://identity.example/verified?code=secret",
    "javascript:alert(1)",
    "not-a-url",
  ]) {
    assert.throws(() => passwordlessRequestOptions(url));
  }
  assert.equal(
    passwordlessRequestOptions("http://localhost:3000/verified").emailRedirectTo,
    "http://localhost:3000/verified"
  );
});

test("passwordless callback policy rejects alternate schemes and ambiguous URLs", () => {
  for (const url of [
    "ftp://identity.example/verified",
    "data:text/html,hello",
    "file:///verified",
    "http://localhost.evil.example/verified",
    "http://127.0.0.2:3000/verified",
    "https://identity.example/verified?next=https://evil.example",
    "https://identity.example/verified#access_token=secret",
    "https://user@identity.example/verified",
  ]) {
    assert.throws(() => passwordlessRequestOptions(url), { message: "Invalid passwordless callback URL" });
  }
  assert.equal(
    passwordlessRequestOptions("https://identity.example/verified").emailRedirectTo,
    "https://identity.example/verified"
  );
  assert.equal(
    passwordlessRequestOptions("http://127.0.0.1:3000/verified").emailRedirectTo,
    "http://127.0.0.1:3000/verified"
  );
});

test("verification resend keeps provider address-specific outcomes neutral", () => {
  for (const code of ["user_not_found", "email_not_found", "email_already_confirmed", "over_email_send_rate_limit"]) {
    assert.equal(verificationResendIsNeutral(code), true);
  }
  for (const code of [undefined, "over_request_rate_limit", "unexpected_failure"]) {
    assert.equal(verificationResendIsNeutral(code), false);
  }
});


test("passwordless provider requests time out once and cannot follow redirects", async () => {
  // Keep the fixture event loop alive while the unref'd AbortSignal timer runs.
  const keepAlive = setTimeout(() => {}, 2000);
  let calls = 0;
  try {
    const bounded = boundedAuthProviderFetch(30, async (_url, init) => {
      calls++;
      assert.equal(init.redirect, "error");
      assert.equal(init.method, "POST");
      return new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
      });
    });
    await assert.rejects(bounded("https://provider.invalid/auth/v1/otp", { method: "POST" }),
      error => error.name === "TimeoutError");
    assert.equal(calls, 1);
  } finally {
    clearTimeout(keepAlive);
  }
});

test("passwordless provider deadline preserves cancellation supplied by the caller", async () => {
  const controller = new AbortController();
  controller.abort();
  const bounded = boundedAuthProviderFetch(30, async (_url, init) => {
    assert.equal(init.signal.aborted, true);
    return new Response(null, {status: 204});
  });
  await bounded("https://provider.invalid/auth/v1/otp", { method: "POST", signal: controller.signal });
});
